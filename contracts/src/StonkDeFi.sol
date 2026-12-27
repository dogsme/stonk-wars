// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title StonkDeFi — STONK WARS paper DeFi arena on Base Sepolia.
/// @notice Testnet only. Paper USD and paper stock balances priced at owner-set
/// NAV (seeded from real Chainlink NAV for Coinbase B20 stocks). Swap, LP,
/// stake, vault and points. No real money, no securities, no presale.
/// Points rank activity only; they do not promise a token or money.
contract StonkDeFi {
    address public immutable owner;
    uint8 public constant STOCK_COUNT = 13;
    uint256 public constant FAUCET_AMOUNT = 10_000 ether; // 10,000 paper USD
    uint256 public constant FAUCET_COOLDOWN = 1 days;
    uint256 public constant CHECKIN_POINTS = 100;
    uint256 public constant SWAP_FEE_BPS = 30; // 0.30%, paid to the stock pool

    string[13] public symbols;
    uint256[13] public prices; // paper USD per share, 18 decimals

    mapping(address => uint256) public paperUsd;
    mapping(address => mapping(uint8 => uint256)) public stockBalance;
    mapping(address => mapping(uint8 => uint256)) public lpShares;
    mapping(address => mapping(uint8 => uint256)) public staked;
    mapping(address => uint256) public vaultBalance;
    mapping(address => uint256) public points;
    mapping(address => uint256) public lastFaucet;
    mapping(address => uint256) public lastCheckIn;
    mapping(address => uint256) public lastAccrual;
    // USD value tracked at entry, used only for points accrual rates.
    mapping(address => uint256) public stakeValueUsd;
    mapping(address => uint256) public lpValueUsd;

    struct Pool { uint256 usdReserve; uint256 stockReserve; uint256 totalShares; }
    Pool[13] public pools;

    address[] public users;
    mapping(address => bool) public isUser;

    bool private locked;

    event FaucetClaimed(address indexed user, uint256 amount);
    event CheckedIn(address indexed user, uint256 pointsAwarded);
    event Swapped(address indexed user, uint8 indexed stock, bool buy, uint256 usdAmount, uint256 stockAmount, uint256 fee);
    event LiquidityAdded(address indexed user, uint8 indexed stock, uint256 usdAmount, uint256 shares);
    event LiquidityRemoved(address indexed user, uint8 indexed stock, uint256 shares, uint256 usdOut, uint256 stockOut);
    event Staked(address indexed user, uint8 indexed stock, uint256 amount);
    event Unstaked(address indexed user, uint8 indexed stock, uint256 amount);
    event VaultDeposited(address indexed user, uint256 amount);
    event VaultWithdrawn(address indexed user, uint256 amount);
    event PointsClaimed(address indexed user, uint256 amount);
    event PriceUpdated(uint8 indexed stock, uint256 price);

    error NotOwner(); error BadStock(); error ZeroAmount(); error Insufficient();
    error Cooldown(); error Locked();

    modifier onlyOwner() { if (msg.sender != owner) revert NotOwner(); _; }
    modifier validStock(uint8 s) { if (s >= STOCK_COUNT) revert BadStock(); _; }
    modifier nonReentrant() { if (locked) revert Locked(); locked = true; _; locked = false; }

    constructor(string[13] memory symbols_, uint256[13] memory prices_) {
        owner = msg.sender;
        symbols = symbols_;
        prices = prices_;
    }

    // ---------- admin ----------
    function setPrice(uint8 stock, uint256 price) external onlyOwner validStock(stock) {
        if (price == 0) revert ZeroAmount();
        prices[stock] = price;
        emit PriceUpdated(stock, price);
    }

    function setPrices(uint256[13] calldata prices_) external onlyOwner {
        for (uint8 i = 0; i < STOCK_COUNT; i++) {
            if (prices_[i] == 0) revert ZeroAmount();
            prices[i] = prices_[i];
            emit PriceUpdated(i, prices_[i]);
        }
    }

    // ---------- internals ----------
    function _register(address u) internal {
        if (!isUser[u]) { isUser[u] = true; users.push(u); lastAccrual[u] = block.timestamp; }
    }

    /// Points rates per day: stake 1 pt / $100, LP 1 pt / $50, vault 1 pt / $200.
    function pendingPoints(address u) public view returns (uint256) {
        uint256 elapsed = block.timestamp - lastAccrual[u];
        if (elapsed == 0 || lastAccrual[u] == 0) return 0;
        uint256 weighted = stakeValueUsd[u] / 100 + lpValueUsd[u] / 50 + vaultBalance[u] / 200;
        return weighted * elapsed / (1 ether * 1 days);
    }

    function _accrue(address u) internal {
        _register(u);
        uint256 p = pendingPoints(u);
        if (p > 0) points[u] += p;
        lastAccrual[u] = block.timestamp;
    }

    function _award(address u, uint256 p) internal { if (p > 0) points[u] += p; }

    // ---------- faucet + check-in ----------
    function claimFaucet() external nonReentrant {
        _accrue(msg.sender);
        if (lastFaucet[msg.sender] != 0 && block.timestamp < lastFaucet[msg.sender] + FAUCET_COOLDOWN) revert Cooldown();
        lastFaucet[msg.sender] = block.timestamp;
        paperUsd[msg.sender] += FAUCET_AMOUNT;
        _award(msg.sender, 10);
        emit FaucetClaimed(msg.sender, FAUCET_AMOUNT);
    }

    function checkIn() external nonReentrant {
        _accrue(msg.sender);
        if (lastCheckIn[msg.sender] != 0 && block.timestamp < lastCheckIn[msg.sender] + 1 days) revert Cooldown();
        lastCheckIn[msg.sender] = block.timestamp;
        _award(msg.sender, CHECKIN_POINTS);
        emit CheckedIn(msg.sender, CHECKIN_POINTS);
    }

    // ---------- swap ----------
    function swapBuy(uint8 stock, uint256 usdAmount) external validStock(stock) nonReentrant {
        if (usdAmount == 0) revert ZeroAmount();
        _accrue(msg.sender);
        if (paperUsd[msg.sender] < usdAmount) revert Insufficient();
        uint256 fee = usdAmount * SWAP_FEE_BPS / 10_000;
        uint256 net = usdAmount - fee;
        uint256 shares = net * 1 ether / prices[stock];
        paperUsd[msg.sender] -= usdAmount;
        stockBalance[msg.sender][stock] += shares;
        pools[stock].usdReserve += fee; // LPs earn swap fees
        _award(msg.sender, usdAmount / (100 ether)); // 1 pt per $100 swapped
        emit Swapped(msg.sender, stock, true, usdAmount, shares, fee);
    }

    function swapSell(uint8 stock, uint256 shareAmount) external validStock(stock) nonReentrant {
        if (shareAmount == 0) revert ZeroAmount();
        _accrue(msg.sender);
        if (stockBalance[msg.sender][stock] < shareAmount) revert Insufficient();
        uint256 gross = shareAmount * prices[stock] / 1 ether;
        uint256 fee = gross * SWAP_FEE_BPS / 10_000;
        stockBalance[msg.sender][stock] -= shareAmount;
        paperUsd[msg.sender] += gross - fee;
        pools[stock].usdReserve += fee;
        _award(msg.sender, gross / (100 ether));
        emit Swapped(msg.sender, stock, false, gross - fee, shareAmount, fee);
    }

    // ---------- LP ----------
    /// Deposit paper USD; half stays as USD reserve, half converts to stock
    /// reserve at NAV. Shares track your slice of the pool.
    function addLiquidity(uint8 stock, uint256 usdAmount) external validStock(stock) nonReentrant {
        if (usdAmount == 0) revert ZeroAmount();
        _accrue(msg.sender);
        if (paperUsd[msg.sender] < usdAmount) revert Insufficient();
        Pool storage pool = pools[stock];
        uint256 poolValue = pool.usdReserve + pool.stockReserve * prices[stock] / 1 ether;
        uint256 shares = (pool.totalShares == 0 || poolValue == 0)
            ? usdAmount
            : usdAmount * pool.totalShares / poolValue;
        if (shares == 0) revert ZeroAmount();
        paperUsd[msg.sender] -= usdAmount;
        uint256 half = usdAmount / 2;
        pool.usdReserve += usdAmount - half;
        pool.stockReserve += half * 1 ether / prices[stock];
        pool.totalShares += shares;
        lpShares[msg.sender][stock] += shares;
        lpValueUsd[msg.sender] += usdAmount;
        _award(msg.sender, usdAmount / (50 ether)); // 1 pt per $50 added
        emit LiquidityAdded(msg.sender, stock, usdAmount, shares);
    }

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
        lpShares[msg.sender][stock] -= shares;
        uint256 valueOut = usdOut + stockOut * prices[stock] / 1 ether;
        lpValueUsd[msg.sender] = lpValueUsd[msg.sender] > valueOut ? lpValueUsd[msg.sender] - valueOut : 0;
        paperUsd[msg.sender] += usdOut;
        stockBalance[msg.sender][stock] += stockOut;
        emit LiquidityRemoved(msg.sender, stock, shares, usdOut, stockOut);
    }

    // ---------- stake ----------
    function stakeStock(uint8 stock, uint256 amount) external validStock(stock) nonReentrant {
        if (amount == 0) revert ZeroAmount();
        _accrue(msg.sender);
        if (stockBalance[msg.sender][stock] < amount) revert Insufficient();
        stockBalance[msg.sender][stock] -= amount;
        staked[msg.sender][stock] += amount;
        stakeValueUsd[msg.sender] += amount * prices[stock] / 1 ether;
        emit Staked(msg.sender, stock, amount);
    }

    function unstakeStock(uint8 stock, uint256 amount) external validStock(stock) nonReentrant {
        if (amount == 0) revert ZeroAmount();
        _accrue(msg.sender);
        if (staked[msg.sender][stock] < amount) revert Insufficient();
        staked[msg.sender][stock] -= amount;
        stockBalance[msg.sender][stock] += amount;
        uint256 v = amount * prices[stock] / 1 ether;
        stakeValueUsd[msg.sender] = stakeValueUsd[msg.sender] > v ? stakeValueUsd[msg.sender] - v : 0;
        emit Unstaked(msg.sender, stock, amount);
    }

    // ---------- vault ----------
    function vaultDeposit(uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        _accrue(msg.sender);
        if (paperUsd[msg.sender] < amount) revert Insufficient();
        paperUsd[msg.sender] -= amount;
        vaultBalance[msg.sender] += amount;
        emit VaultDeposited(msg.sender, amount);
    }

    function vaultWithdraw(uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        _accrue(msg.sender);
        if (vaultBalance[msg.sender] < amount) revert Insufficient();
        vaultBalance[msg.sender] -= amount;
        paperUsd[msg.sender] += amount;
        emit VaultWithdrawn(msg.sender, amount);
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

    /// Leaderboard source: every registered user and their points.
    /// Frontend sorts. Points rank activity only.
    function leaderboard() external view returns (address[] memory addrs, uint256[] memory pts) {
        addrs = users;
        pts = new uint256[](users.length);
        for (uint256 i = 0; i < users.length; i++) pts[i] = points[users[i]] + pendingPoints(users[i]);
    }
}
