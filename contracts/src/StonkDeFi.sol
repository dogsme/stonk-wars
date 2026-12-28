// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title StonkDeFi — STONK WARS paper DeFi arena on Base Sepolia.
/// @notice Testnet only. Paper USD and paper stock balances priced at owner-set
/// NAV (seeded from real Chainlink NAV for Coinbase B20 stocks). Swap, LP,
/// stake, vault and points. No real money, no securities, no presale.
/// Points rank activity only; they do not promise a token or money.
contract StonkDeFi {
    uint256 public constant VERSION = 5;
    uint256 public immutable seasonStart;
    uint256 public constant SEASON_LENGTH = 30 days;
    uint256 public constant MAX_PRICE_AGE = 7 days; // swap/LP/stake revert beyond this
    uint256 public constant PRICE_WARN_AGE = 36 hours; // UI warning threshold
    uint256 public constant MAX_DEVIATION_BPS = 2_000; // setPrices move cap 20%
    uint256 public constant GRANT_TIMELOCK = 48 hours;
    address public grantProposer;
    address public grantExecutor;
    address public immutable owner;
    uint8 public constant STOCK_COUNT = 13;
    uint256 public constant FAUCET_AMOUNT = 10_000 ether; // 10,000 paper USD
    uint256 public constant FAUCET_COOLDOWN = 1 days;
    uint256 public constant CHECKIN_FEE = 0.01 ether; // $0.01 paper USD, to platform
    uint256 public constant CHECKIN_MIN_GAP = 20 hours; // anti double check-in
    uint256 public constant CHECKIN_WINDOW = 36 hours; // streak survives within this
    uint256 public platformFees; // check-in fees + 0.25% transaction fees, paper USD
    uint256 public grantsPool; // early-exit penalties, paper USD, grant rules only
    uint256 public constant PLATFORM_FEE_BPS = 25; // 0.25% of every transaction
    uint256 public constant SWAP_FEE_BPS = 30; // swap total: 0.25% platform + 0.05% LP pool
    uint256 public constant PENALTY_MAX_BPS = 100; // 1% early-exit penalty
    uint256 public constant PENALTY_FULL_UNTIL = 7 days;
    uint256 public constant PENALTY_ZERO_AT = 30 days;
    uint256 public constant GRANT_CAP = 1_000 ether; // max paper USD per grant

    string[13] public symbols;
    uint256[13] public prices; // paper USD per share, 18 decimals
    uint256[13] public pricesUpdatedAt;

    mapping(address => uint256) public paperUsd;
    mapping(address => mapping(uint8 => uint256)) public stockBalance;
    mapping(address => mapping(uint8 => uint256)) public lpShares;
    mapping(address => mapping(uint8 => uint256)) public staked;
    mapping(address => uint256) public vaultBalance;
    mapping(address => uint256) public points;
    mapping(address => uint256) public lastFaucet;
    mapping(address => uint256) public lastCheckIn;
    mapping(address => uint256) public streakDays;
    mapping(address => mapping(uint8 => uint256)) public stakeSince;
    mapping(address => mapping(uint8 => uint256)) public lpSince;
    mapping(address => uint256) public lastAccrual;
    // Fixed daily points pool, split pro-rata by weight. Weight is the
    // USD value of a position at entry times its multiplier, scaled x2
    // so vault 0.5x stays exact: LP 4 per USD, stake 2, vault 1.
    // More total weight means fewer points per dollar. A large deposit
    // still earns a large share, at the same per-dollar rate as anyone.
    uint256 public constant DAILY_POINTS_POOL = 100_000;
    uint256 public totalWeight;
    uint256 public accPointsPerWeight; // scaled by ACC_SCALE
    uint256 public lastPoolUpdate;
    mapping(address => uint256) public userWeight;
    mapping(address => uint256) public userAccSnapshot;
    // Fractional points carry, scaled remainder, so small shares of the
    // pool never lose accrual to rounding.
    mapping(address => uint256) public accrualCarry;
    // USD value tracked at entry per stock, the basis of points weight.
    // Price moves after entry do not change weight.
    mapping(address => mapping(uint8 => uint256)) public stakeEntryUsd;
    mapping(address => mapping(uint8 => uint256)) public lpEntryUsd;

    struct Pool { uint256 usdReserve; uint256 stockReserve; uint256 totalShares; }
    Pool[13] public pools;

    address[] public users;
    mapping(address => bool) public isUser;

    bool private locked;

    event FaucetClaimed(address indexed user, uint256 amount);
    event CheckedIn(address indexed user, uint256 streakDay, uint256 pointsAwarded, uint256 fee);
    event Swapped(address indexed user, uint8 indexed stock, bool buy, uint256 usdAmount, uint256 stockAmount, uint256 fee);
    event LiquidityAdded(address indexed user, uint8 indexed stock, uint256 usdAmount, uint256 shares);
    event LiquidityRemoved(address indexed user, uint8 indexed stock, uint256 shares, uint256 usdOut, uint256 stockOut);
    event Staked(address indexed user, uint8 indexed stock, uint256 amount);
    event Unstaked(address indexed user, uint8 indexed stock, uint256 amount);
    event VaultDeposited(address indexed user, uint256 amount);
    event VaultWithdrawn(address indexed user, uint256 amount);
    event PointsClaimed(address indexed user, uint256 amount);
    event PriceUpdated(uint8 indexed stock, uint256 price);
    event PlatformFee(address indexed user, uint256 amount);
    event EarlyExitPenalty(address indexed user, uint256 amount);
    event GrantProposed(uint256 indexed id, address indexed recipient, uint256 amount, uint256 season);
    event GrantExecuted(uint256 indexed id, address indexed recipient, uint256 amount, uint256 season);

    error NotOwner(); error BadStock(); error ZeroAmount(); error Insufficient();
    error Cooldown(); error Locked(); error PriceStale(); error DeviationTooLarge();
    error Slippage(); error Expired(); error NotProposer(); error NotExecutor(); error Timelock();

    modifier onlyOwner() { if (msg.sender != owner) revert NotOwner(); _; }
    modifier validStock(uint8 s) { if (s >= STOCK_COUNT) revert BadStock(); _; }
    modifier nonReentrant() { if (locked) revert Locked(); locked = true; _; locked = false; }

    constructor(string[13] memory symbols_, uint256[13] memory prices_) {
        owner = msg.sender;
        grantProposer = msg.sender;
        seasonStart = block.timestamp;
        lastPoolUpdate = block.timestamp;
        symbols = symbols_;
        for (uint8 i = 0; i < STOCK_COUNT; i++) {
            if (prices_[i] == 0) revert ZeroAmount();
            prices[i] = prices_[i];
            pricesUpdatedAt[i] = block.timestamp;
        }
    }

    function seasonEndsAt() external view returns (uint256) { return seasonStart + SEASON_LENGTH; }

    function _checkDeviation(uint8 stock, uint256 price) internal view {
        uint256 old = prices[stock];
        uint256 diff = price > old ? price - old : old - price;
        if (diff * 10_000 > old * MAX_DEVIATION_BPS) revert DeviationTooLarge();
    }

    function _requireFresh(uint8 stock) internal view {
        if (block.timestamp > pricesUpdatedAt[stock] + MAX_PRICE_AGE) revert PriceStale();
    }

    // ---------- admin ----------
    function setPrice(uint8 stock, uint256 price) external onlyOwner validStock(stock) {
        if (price == 0) revert ZeroAmount();
        _checkDeviation(stock, price);
        prices[stock] = price;
        pricesUpdatedAt[stock] = block.timestamp;
        emit PriceUpdated(stock, price);
    }

    function setPrices(uint256[13] calldata prices_) external onlyOwner {
        for (uint8 i = 0; i < STOCK_COUNT; i++) {
            if (prices_[i] == 0) revert ZeroAmount();
            _checkDeviation(i, prices_[i]);
            prices[i] = prices_[i];
            pricesUpdatedAt[i] = block.timestamp;
            emit PriceUpdated(i, prices_[i]);
        }
    }

    // ---------- internals ----------
    function _register(address u) internal {
        if (!isUser[u]) { isUser[u] = true; users.push(u); lastAccrual[u] = block.timestamp; }
    }

    /// Fixed pool accrual. The pool emits DAILY_POINTS_POOL points per
    /// day, split by weight share over time. Check-in streak points are
    /// separate and never draw from this pool. Weight only counts while
    /// a position is held, so churn in and out earns about nothing.
    uint256 internal constant ACC_SCALE = 1e36;

    function _projectedAcc() internal view returns (uint256) {
        if (totalWeight == 0 || block.timestamp <= lastPoolUpdate) return accPointsPerWeight;
        uint256 elapsed = block.timestamp - lastPoolUpdate;
        return accPointsPerWeight
            + elapsed * DAILY_POINTS_POOL * ACC_SCALE / (1 days * totalWeight);
    }

    function _updatePool() internal {
        accPointsPerWeight = _projectedAcc();
        lastPoolUpdate = block.timestamp;
    }

    function pendingPoints(address u) public view returns (uint256) {
        uint256 scaled = accrualCarry[u]
            + userWeight[u] * (_projectedAcc() - userAccSnapshot[u]);
        return scaled / ACC_SCALE;
    }

    function _accrue(address u) internal {
        _register(u);
        _updatePool();
        uint256 scaled = accrualCarry[u]
            + userWeight[u] * (accPointsPerWeight - userAccSnapshot[u]);
        uint256 p = scaled / ACC_SCALE;
        if (p > 0) points[u] += p;
        accrualCarry[u] = scaled % ACC_SCALE;
        userAccSnapshot[u] = accPointsPerWeight;
        lastAccrual[u] = block.timestamp;
    }

    /// Weight changes only after _accrue banked points at the old weight.
    function _addWeight(address u, uint256 w) internal {
        userWeight[u] += w;
        totalWeight += w;
    }

    function _removeWeight(address u, uint256 w) internal {
        if (w > userWeight[u]) w = userWeight[u];
        userWeight[u] -= w;
        totalWeight -= w;
    }

    /// Estimated pool points per day at the current share. Moves as
    /// total weight moves. Estimate only, not a promise.
    function estimatedPointsPerDay(address u) public view returns (uint256) {
        if (totalWeight == 0) return 0;
        return DAILY_POINTS_POOL * userWeight[u] / totalWeight;
    }

    /// Pool state for the UI: daily pool, user weight, total weight,
    /// share in basis points, estimated points per day.
    function pointsPoolInfo(address u) external view returns (
        uint256 dailyPool, uint256 weight, uint256 totalW,
        uint256 shareBps, uint256 estPerDay
    ) {
        dailyPool = DAILY_POINTS_POOL;
        weight = userWeight[u];
        totalW = totalWeight;
        shareBps = totalWeight == 0 ? 0 : userWeight[u] * 10_000 / totalWeight;
        estPerDay = estimatedPointsPerDay(u);
    }

    function _award(address u, uint256 p) internal { if (p > 0) points[u] += p; }

    /// Platform takes 0.25% of transaction value; the rest stays with the
    /// user / farmer position. Paper USD accounting on testnet.
    function _platformFee(address u, uint256 value) internal returns (uint256 fee) {
        fee = value * PLATFORM_FEE_BPS / 10_000;
        if (fee > 0) { platformFees += fee; emit PlatformFee(u, fee); }
    }

    /// Early-exit penalty rate: 1% before day 7, then linear down to 0 at day 30.
    function penaltyBps(uint256 since) public view returns (uint256) {
        if (since == 0) return 0;
        uint256 age = block.timestamp - since;
        if (age < PENALTY_FULL_UNTIL) return PENALTY_MAX_BPS;
        if (age >= PENALTY_ZERO_AT) return 0;
        return PENALTY_MAX_BPS * (PENALTY_ZERO_AT - age) / (PENALTY_ZERO_AT - PENALTY_FULL_UNTIL);
    }

    function _penalty(address u, uint256 since, uint256 value) internal returns (uint256 pen) {
        pen = value * penaltyBps(since) / 10_000;
        if (pen > 0) { grantsPool += pen; emit EarlyExitPenalty(u, pen); }
    }

    // ---------- grants pool ----------
    /// Penalties accumulate here, never to the platform. Funds leave only
    /// through a written grant: capped per grant, named recipient who is
    /// not the owner, tagged with a season, fully onchain and transparent.
    struct Grant { address recipient; uint256 amount; uint256 season; uint256 eta; bool executed; }
    Grant[] public grants;

    /// Proposer and executor are separate roles; neither may be the other.
    /// Owner only assigns roles, owner alone cannot move grants.
    function setGrantRoles(address proposer, address executor) external onlyOwner {
        if (proposer == address(0) || executor == address(0) || proposer == executor) revert Insufficient();
        grantProposer = proposer;
        grantExecutor = executor;
    }

    function proposeGrant(address recipient, uint256 amount, uint256 season) external returns (uint256 id) {
        if (msg.sender != grantProposer) revert NotProposer();
        if (amount == 0 || amount > GRANT_CAP) revert ZeroAmount();
        if (recipient == address(0) || recipient == owner || recipient == grantProposer || recipient == grantExecutor) revert Insufficient();
        id = grants.length;
        grants.push(Grant(recipient, amount, season, block.timestamp + GRANT_TIMELOCK, false));
        emit GrantProposed(id, recipient, amount, season);
    }

    function executeGrant(uint256 id) external nonReentrant {
        if (msg.sender != grantExecutor) revert NotExecutor();
        Grant storage g = grants[id];
        if (block.timestamp < g.eta) revert Timelock();
        if (g.executed || g.amount > grantsPool) revert Insufficient();
        g.executed = true;
        grantsPool -= g.amount;
        paperUsd[g.recipient] += g.amount;
        _register(g.recipient);
        emit GrantExecuted(id, g.recipient, g.amount, g.season);
    }

    function grantCount() external view returns (uint256) { return grants.length; }

    // ---------- faucet + check-in ----------
    function claimFaucet() external nonReentrant {
        _accrue(msg.sender);
        if (lastFaucet[msg.sender] != 0 && block.timestamp < lastFaucet[msg.sender] + FAUCET_COOLDOWN) revert Cooldown();
        lastFaucet[msg.sender] = block.timestamp;
        paperUsd[msg.sender] += FAUCET_AMOUNT; // no points: faucet is free, points need held positions or streak
        emit FaucetClaimed(msg.sender, FAUCET_AMOUNT);
    }

    /// Streak tier: days 1-7 = 500, 8-14 = 700, 15-21 = 1000,
    /// 22-28 = 1400, 29+ = 2000 cap.
    function pointsForStreakDay(uint256 day) public pure returns (uint256) {
        if (day <= 7) return 500;
        if (day <= 14) return 700;
        if (day <= 21) return 1000;
        if (day <= 28) return 1400;
        return 2000;
    }

    /// Paid daily check-in. Fee is $0.01 paper USD on testnet, paid to the
    /// platform. On testnet the fee comes from the free faucet, so it tests
    /// the mechanic only; real anti-sybil cost starts when a mainnet fee is
    /// charged in a real asset. Multi-wallet farming is disqualifiable
    /// under the published season rules. Streak continues
    /// when the previous check-in was within 36 hours; later than that the
    /// streak resets to day 1. Banked points never reset.
    function checkIn() external nonReentrant {
        _accrue(msg.sender);
        uint256 last = lastCheckIn[msg.sender];
        if (last != 0 && block.timestamp < last + CHECKIN_MIN_GAP) revert Cooldown();
        if (paperUsd[msg.sender] < CHECKIN_FEE) revert Insufficient();
        paperUsd[msg.sender] -= CHECKIN_FEE;
        platformFees += CHECKIN_FEE;
        uint256 day = (last != 0 && block.timestamp <= last + CHECKIN_WINDOW)
            ? streakDays[msg.sender] + 1 : 1;
        streakDays[msg.sender] = day;
        lastCheckIn[msg.sender] = block.timestamp;
        uint256 pts = pointsForStreakDay(day);
        _award(msg.sender, pts);
        emit CheckedIn(msg.sender, day, pts, CHECKIN_FEE);
    }

    /// Streak state for the UI: current streak, last check-in, points the
    /// next check-in would earn right now, earliest next check-in time,
    /// streak expiry time, and the fee.
    function streakInfo(address u) external view returns (
        uint256 streak, uint256 last, uint256 nextPoints,
        uint256 nextAvailableAt, uint256 streakExpiresAt, uint256 fee
    ) {
        streak = streakDays[u];
        last = lastCheckIn[u];
        uint256 nextDay = (last != 0 && block.timestamp <= last + CHECKIN_WINDOW) ? streak + 1 : 1;
        nextPoints = pointsForStreakDay(nextDay);
        nextAvailableAt = last == 0 ? 0 : last + CHECKIN_MIN_GAP;
        streakExpiresAt = last == 0 ? 0 : last + CHECKIN_WINDOW;
        fee = CHECKIN_FEE;
    }

    // ---------- swap ----------
    /// Swap fee 0.30% total: 0.25% to the platform, 0.05% to the stock
    /// pool for LP farmers. The rest goes to the trader.
    function swapBuy(uint8 stock, uint256 usdAmount, uint256 minSharesOut, uint256 deadline) external validStock(stock) nonReentrant {
        if (block.timestamp > deadline) revert Expired();
        _requireFresh(stock);
        if (usdAmount == 0) revert ZeroAmount();
        _accrue(msg.sender);
        if (paperUsd[msg.sender] < usdAmount) revert Insufficient();
        uint256 fee = usdAmount * SWAP_FEE_BPS / 10_000;
        uint256 platformCut = _platformFee(msg.sender, usdAmount);
        uint256 net = usdAmount - fee;
        uint256 shares = net * 1 ether / prices[stock];
        if (shares < minSharesOut || shares == 0) revert Slippage();
        paperUsd[msg.sender] -= usdAmount;
        stockBalance[msg.sender][stock] += shares;
        pools[stock].usdReserve += fee - platformCut; // LP farmers earn the rest; swaps earn no instant points
        emit Swapped(msg.sender, stock, true, usdAmount, shares, fee);
    }

    function swapSell(uint8 stock, uint256 shareAmount, uint256 minUsdOut, uint256 deadline) external validStock(stock) nonReentrant {
        if (block.timestamp > deadline) revert Expired();
        _requireFresh(stock);
        if (shareAmount == 0) revert ZeroAmount();
        _accrue(msg.sender);
        if (stockBalance[msg.sender][stock] < shareAmount) revert Insufficient();
        uint256 gross = shareAmount * prices[stock] / 1 ether;
        uint256 fee = gross * SWAP_FEE_BPS / 10_000;
        if (gross - fee < minUsdOut) revert Slippage();
        uint256 platformCut = _platformFee(msg.sender, gross);
        stockBalance[msg.sender][stock] -= shareAmount;
        paperUsd[msg.sender] += gross - fee;
        pools[stock].usdReserve += fee - platformCut; // no instant swap points, wash trading earns nothing
        emit Swapped(msg.sender, stock, false, gross - fee, shareAmount, fee);
    }

    // ---------- LP ----------
    /// Add paper USD: platform takes 0.25%, the rest enters the pool
    /// (half USD reserve, half stock reserve at NAV) for the LP farmer.
    function addLiquidity(uint8 stock, uint256 usdAmount) external validStock(stock) nonReentrant {
        _requireFresh(stock);
        if (usdAmount == 0) revert ZeroAmount();
        _accrue(msg.sender);
        if (paperUsd[msg.sender] < usdAmount) revert Insufficient();
        uint256 net = usdAmount - _platformFee(msg.sender, usdAmount);
        Pool storage pool = pools[stock];
        uint256 poolValue = pool.usdReserve + pool.stockReserve * prices[stock] / 1 ether;
        uint256 shares = (pool.totalShares == 0 || poolValue == 0)
            ? net : net * pool.totalShares / poolValue;
        if (shares == 0) revert ZeroAmount();
        paperUsd[msg.sender] -= usdAmount;
        uint256 half = net / 2;
        pool.usdReserve += net - half;
        pool.stockReserve += half * 1 ether / prices[stock];
        pool.totalShares += shares;
        // weighted-average entry time: old dust cannot age a new large position
        uint256 oldLp = lpShares[msg.sender][stock];
        lpSince[msg.sender][stock] = oldLp == 0 ? block.timestamp
            : (oldLp * lpSince[msg.sender][stock] + shares * block.timestamp) / (oldLp + shares);
        lpShares[msg.sender][stock] += shares; // LP weight counts while pooled, never instant points
        lpEntryUsd[msg.sender][stock] += net;
        _addWeight(msg.sender, net * 4); // LP 2x, x2 scale
        emit LiquidityAdded(msg.sender, stock, usdAmount, shares);
    }

    /// Remove LP: platform takes 0.25% of exit value, early-exit penalty
    /// (1% before day 7, linear to 0 at day 30) goes to the grants pool,
    /// the rest goes to the LP farmer.
    function removeLiquidity(uint8 stock, uint256 shares) external validStock(stock) nonReentrant {
        if (shares == 0) revert ZeroAmount();
        _accrue(msg.sender);
        if (lpShares[msg.sender][stock] < shares) revert Insufficient();
        Pool storage pool = pools[stock];
        uint256 usdOut = pool.usdReserve * shares / pool.totalShares;
        uint256 stockOut = pool.stockReserve * shares / pool.totalShares;
        pool.usdReserve -= usdOut;
        pool.stockReserve -= stockOut;
        pool.totalShares -= shares;
        uint256 since = lpSince[msg.sender][stock];
        uint256 entryCut = shares >= lpShares[msg.sender][stock]
            ? lpEntryUsd[msg.sender][stock]
            : lpEntryUsd[msg.sender][stock] * shares / lpShares[msg.sender][stock];
        lpEntryUsd[msg.sender][stock] -= entryCut;
        _removeWeight(msg.sender, entryCut * 4);
        lpShares[msg.sender][stock] -= shares;
        if (lpShares[msg.sender][stock] == 0) lpSince[msg.sender][stock] = 0;
        uint256 valueOut = usdOut + stockOut * prices[stock] / 1 ether;
        uint256 deductions = _platformFee(msg.sender, valueOut)
            + _penalty(msg.sender, since, valueOut);
        // deductions come out of the USD leg first, then the stock leg
        if (deductions <= usdOut) { usdOut -= deductions; }
        else {
            uint256 rest = deductions - usdOut; usdOut = 0;
            uint256 stockCut = rest * 1 ether / prices[stock];
            stockOut = stockOut > stockCut ? stockOut - stockCut : 0;
        }
        paperUsd[msg.sender] += usdOut;
        stockBalance[msg.sender][stock] += stockOut;
        emit LiquidityRemoved(msg.sender, stock, shares, usdOut, stockOut);
    }

    // ---------- stake ----------
    /// Stake shares: platform takes 0.25% of the staked value, the rest
    /// (99.75% of shares) is staked for the farmer.
    function stakeStock(uint8 stock, uint256 amount) external validStock(stock) nonReentrant {
        _requireFresh(stock);
        if (amount == 0) revert ZeroAmount();
        _accrue(msg.sender);
        if (stockBalance[msg.sender][stock] < amount) revert Insufficient();
        uint256 value = amount * prices[stock] / 1 ether;
        _platformFee(msg.sender, value);
        uint256 net = amount - amount * PLATFORM_FEE_BPS / 10_000;
        stockBalance[msg.sender][stock] -= amount;
        uint256 oldStake = staked[msg.sender][stock];
        stakeSince[msg.sender][stock] = oldStake == 0 ? block.timestamp
            : (oldStake * stakeSince[msg.sender][stock] + net * block.timestamp) / (oldStake + net);
        staked[msg.sender][stock] += net;
        uint256 entryUsd = net * prices[stock] / 1 ether;
        stakeEntryUsd[msg.sender][stock] += entryUsd;
        _addWeight(msg.sender, entryUsd * 2); // stake 1x, x2 scale
        emit Staked(msg.sender, stock, net);
    }

    /// Unstake: platform 0.25% of exit value, early-exit penalty to the
    /// grants pool, the rest returns to the farmer.
    function unstakeStock(uint8 stock, uint256 amount) external validStock(stock) nonReentrant {
        if (amount == 0) revert ZeroAmount();
        _accrue(msg.sender);
        if (staked[msg.sender][stock] < amount) revert Insufficient();
        uint256 value = amount * prices[stock] / 1 ether;
        uint256 deductions = _platformFee(msg.sender, value)
            + _penalty(msg.sender, stakeSince[msg.sender][stock], value);
        uint256 cutShares = deductions * 1 ether / prices[stock];
        uint256 entryCut = amount >= staked[msg.sender][stock]
            ? stakeEntryUsd[msg.sender][stock]
            : stakeEntryUsd[msg.sender][stock] * amount / staked[msg.sender][stock];
        stakeEntryUsd[msg.sender][stock] -= entryCut;
        _removeWeight(msg.sender, entryCut * 2);
        staked[msg.sender][stock] -= amount;
        if (staked[msg.sender][stock] == 0) stakeSince[msg.sender][stock] = 0;
        stockBalance[msg.sender][stock] += amount > cutShares ? amount - cutShares : 0;
        emit Unstaked(msg.sender, stock, amount);
    }

    // ---------- vault ----------
    /// Vault deposit: platform 0.25%, the rest is parked for the farmer.
    function vaultDeposit(uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        _accrue(msg.sender);
        if (paperUsd[msg.sender] < amount) revert Insufficient();
        uint256 net = amount - _platformFee(msg.sender, amount);
        paperUsd[msg.sender] -= amount;
        vaultBalance[msg.sender] += net;
        _addWeight(msg.sender, net); // vault 0.5x, x2 scale
        emit VaultDeposited(msg.sender, net);
    }

    /// Vault withdraw: platform 0.25%, the rest returns to the farmer.
    function vaultWithdraw(uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        _accrue(msg.sender);
        if (vaultBalance[msg.sender] < amount) revert Insufficient();
        uint256 net = amount - _platformFee(msg.sender, amount);
        vaultBalance[msg.sender] -= amount;
        _removeWeight(msg.sender, amount);
        paperUsd[msg.sender] += net;
        emit VaultWithdrawn(msg.sender, net);
    }

    function claimPoints() external nonReentrant {
        uint256 before = points[msg.sender];
        _accrue(msg.sender);
        emit PointsClaimed(msg.sender, points[msg.sender] - before);
    }

    // ---------- views ----------
    function userCount() external view returns (uint256) { return users.length; }

    function poolInfo(uint8 stock) external view validStock(stock)
        returns (uint256 usdReserve, uint256 stockReserve, uint256 totalShares, uint256 price)
    {
        Pool storage p = pools[stock];
        return (p.usdReserve, p.stockReserve, p.totalShares, prices[stock]);
    }

    function userInfo(address u) external view returns (
        uint256 usd, uint256 pts, uint256 pending, uint256 vault,
        uint256 faucetAt, uint256 checkInAt
    ) {
        return (paperUsd[u], points[u], pendingPoints(u), vaultBalance[u], lastFaucet[u], lastCheckIn[u]);
    }

    /// All per-stock balances for a user in one call.
    function userStocks(address u) external view returns (
        uint256[13] memory held, uint256[13] memory stakedAmt, uint256[13] memory lp
    ) {
        for (uint8 i = 0; i < STOCK_COUNT; i++) {
            held[i] = stockBalance[u][i];
            stakedAmt[i] = staked[u][i];
            lp[i] = lpShares[u][i];
        }
    }

    function allPools() external view returns (
        uint256[13] memory usdRes, uint256[13] memory stockRes, uint256[13] memory totalShares
    ) {
        for (uint8 i = 0; i < STOCK_COUNT; i++) {
            usdRes[i] = pools[i].usdReserve;
            stockRes[i] = pools[i].stockReserve;
            totalShares[i] = pools[i].totalShares;
        }
    }

    function allPrices() external view returns (uint256[13] memory px, uint256[13] memory updatedAt) {
        return (prices, pricesUpdatedAt);
    }

    function leaderboardPage(uint256 offset, uint256 limit)
        external view returns (address[] memory addrs, uint256[] memory pts, uint256 total)
    {
        total = users.length;
        if (offset >= total || limit == 0) return (new address[](0), new uint256[](0), total);
        uint256 n = total - offset < limit ? total - offset : limit;
        addrs = new address[](n); pts = new uint256[](n);
        for (uint256 i = 0; i < n; i++) {
            addrs[i] = users[offset + i];
            pts[i] = points[addrs[i]] + pendingPoints(addrs[i]);
        }
    }

    /// Leaderboard source: every registered user and their points.
    /// Frontend sorts. Points rank activity only.
    function leaderboard() external view returns (address[] memory addrs, uint256[] memory pts) {
        addrs = users;
        pts = new uint256[](users.length);
        for (uint256 i = 0; i < users.length; i++) pts[i] = points[users[i]] + pendingPoints(users[i]);
    }
}
