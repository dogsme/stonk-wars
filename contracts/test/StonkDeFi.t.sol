// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {StonkDeFi} from "../src/StonkDeFi.sol";

interface Vm {
    function prank(address) external;
    function warp(uint256) external;
    function expectRevert() external;
}

contract StonkDeFiTest {
    Vm constant vm = Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);
    StonkDeFi defi;
    address alice = address(0xA11CE);
    address bob = address(0xB0B);

    function setUp() public {
        string[13] memory syms = ["AAPLc","AMZNc","ANTc","CRCLc","GOOGLc","INTCc","METAc","MSFTc","MSTRc","NVDAc","SNDKc","SPCXc","TSLAc"];
        uint256[13] memory px;
        for (uint8 i = 0; i < 13; i++) px[i] = 100 ether; // $100 each for clean math
        defi = new StonkDeFi(syms, px);
    }

    function assertEq(uint256 a, uint256 b, string memory m) internal pure {
        require(a == b, m);
    }
    function assertGt(uint256 a, uint256 b, string memory m) internal pure {
        require(a > b, m);
    }
    // Pool split truncates by at most a point or two; never above pool.
    function assertPoolEq(uint256 a, uint256 b, string memory m) internal pure {
        require(a <= b && a + 2 >= b, m);
    }
    function _refreshPrices() internal {
        uint256[13] memory px;
        for (uint8 i = 0; i < 13; i++) px[i] = 100 ether;
        defi.setPrices(px);
    }
    function _setPriceGradual(uint8 stock, uint256 target) internal {
        (,,, uint256 cur) = defi.poolInfo(stock);
        while (cur != target) {
            uint256 next = target > cur ? cur * 120 / 100 : cur * 80 / 100;
            if ((target > cur && next > target) || (target < cur && next < target)) next = target;
            defi.setPrice(stock, next);
            cur = next;
        }
    }

    function testFaucetAndCooldown() public {
        vm.prank(alice); defi.claimFaucet();
        assertEq(defi.paperUsd(alice), 10_000 ether, "faucet amount");
        assertEq(defi.points(alice), 0, "faucet gives no points");
        vm.prank(alice); vm.expectRevert(); defi.claimFaucet();
        vm.warp(block.timestamp + 1 days + 1);
        vm.prank(alice); defi.claimFaucet();
        assertEq(defi.paperUsd(alice), 20_000 ether, "second faucet");
    }

    function _checkInDays(address u, uint256 n) internal {
        for (uint256 i = 0; i < n; i++) {
            vm.prank(u); defi.checkIn();
            vm.warp(block.timestamp + 24 hours);
        }
    }

    function testCheckInDaily() public {
        vm.prank(alice); defi.claimFaucet(); // 0 pts, 10,000 paper USD
        vm.prank(alice); defi.checkIn(); // streak day 1 = 5 pts, fee $0.01
        assertEq(defi.points(alice), 500, "day1 streak points");
        assertEq(defi.streakDays(alice), 1, "streak day 1");
        assertEq(defi.paperUsd(alice), 10_000 ether - 0.01 ether, "fee deducted");
        assertEq(defi.platformFees(), 0.01 ether, "fee to platform");
        vm.prank(alice); vm.expectRevert(); defi.checkIn(); // double within 20h
        vm.warp(block.timestamp + 24 hours);
        vm.prank(alice); defi.checkIn(); // day 2 = 5 pts
        assertEq(defi.points(alice), 1000, "day2 streak points");
        assertEq(defi.platformFees(), 0.02 ether, "platform fees accumulate");
    }

    function testCheckInInsufficientFeeReverts() public {
        vm.prank(bob); vm.expectRevert(); defi.checkIn(); // no paper USD yet
        assertEq(defi.platformFees(), 0, "no fee taken on revert");
    }

    function testStreakTiers() public {
        vm.prank(alice); defi.claimFaucet();
        // pure tier table
        assertEq(defi.pointsForStreakDay(1), 500, "tier d1");
        assertEq(defi.pointsForStreakDay(7), 500, "tier d7");
        assertEq(defi.pointsForStreakDay(8), 700, "tier d8");
        assertEq(defi.pointsForStreakDay(14), 700, "tier d14");
        assertEq(defi.pointsForStreakDay(15), 1000, "tier d15");
        assertEq(defi.pointsForStreakDay(21), 1000, "tier d21");
        assertEq(defi.pointsForStreakDay(22), 1400, "tier d22");
        assertEq(defi.pointsForStreakDay(28), 1400, "tier d28");
        assertEq(defi.pointsForStreakDay(29), 2000, "tier d29 cap");
        assertEq(defi.pointsForStreakDay(90), 2000, "tier cap holds");
        // walk 29 days: 7*500 + 7*700 + 7*1000 + 7*1400 + 2000 = 27200
        _checkInDays(alice, 29);
        assertEq(defi.streakDays(alice), 29, "streak 29");
        assertEq(defi.points(alice), 27200, "streak points total");
        assertEq(defi.platformFees(), 0.29 ether, "29 fees to platform");
    }

    function testStreakResetAfterWindowKeepsPoints() public {
        vm.prank(alice); defi.claimFaucet();
        _checkInDays(alice, 8); // streak 8, points 7*500 + 700 = 4200
        assertEq(defi.points(alice), 4200, "points before reset");
        vm.warp(block.timestamp + 36 hours + 1); // last check-in was 24h before warp end... exceed window
        vm.prank(alice); defi.checkIn();
        assertEq(defi.streakDays(alice), 1, "streak reset to day 1");
        assertEq(defi.points(alice), 4200 + 500, "old points kept, day1 tier again");
    }

    function testStreakSurvivesWithin36h() public {
        vm.prank(alice); defi.claimFaucet();
        vm.prank(alice); defi.checkIn();
        vm.warp(block.timestamp + 36 hours); // exactly at window edge
        vm.prank(alice); defi.checkIn();
        assertEq(defi.streakDays(alice), 2, "streak continues at 36h");
    }

    function testNoPhantomAccrualAfterPriceDrop() public {
        vm.prank(alice); defi.claimFaucet();
        vm.prank(alice); defi.swapBuy(0, 1000 ether, 0, block.timestamp + 1 days);
        vm.prank(alice); defi.stakeStock(0, 9.97 ether);
        _setPriceGradual(0, 50 ether); // price halves while staked
        { uint256 amt = defi.staked(alice, 0); vm.prank(alice); defi.unstakeStock(0, amt); }
        vm.warp(block.timestamp + 30 days);
        assertEq(defi.pendingPoints(alice), 0, "no phantom stake accrual");
        // LP side
        vm.prank(bob); defi.claimFaucet();
        defi.setPrice(1, 100 ether); // refresh timestamp after 30 day warp
        vm.prank(bob); defi.addLiquidity(1, 2000 ether);
        _setPriceGradual(1, 10 ether);
        { uint256 sh = defi.lpShares(bob, 1); vm.prank(bob); defi.removeLiquidity(1, sh); }
        vm.warp(block.timestamp + 30 days);
        assertEq(defi.pendingPoints(bob), 0, "no phantom LP accrual");
    }

    function testSwapBuySell() public {
        vm.prank(alice); defi.claimFaucet();
        vm.prank(alice); defi.swapBuy(0, 1000 ether, 0, block.timestamp + 1 days);
        // fee 0.3% = $3, net $997 at $100 = 9.97 shares
        assertEq(defi.stockBalance(alice, 0), 9.97 ether, "shares bought");
        assertEq(defi.paperUsd(alice), 9_000 ether, "usd after buy");
        (uint256 usdRes,,,) = defi.poolInfo(0);
        assertEq(usdRes, 0.5 ether, "0.05% swap fee to LP pool");
        assertEq(defi.platformFees(), 2.5 ether, "0.25% swap fee to platform");
        assertEq(defi.points(alice), 0, "swap gives no instant points");
        vm.prank(alice); defi.swapSell(0, 9.97 ether, 0, block.timestamp + 1 days);
        // gross $997, fee $2.991, net $994.009
        assertEq(defi.paperUsd(alice), 9_000 ether + 994.009 ether, "usd after sell");
        assertEq(defi.stockBalance(alice, 0), 0, "shares sold");
    }

    function testSwapInsufficientReverts() public {
        vm.prank(alice); vm.expectRevert(); defi.swapBuy(0, 1 ether, 0, block.timestamp + 1 days);
    }

    function testLpAddRemove() public {
        vm.prank(alice); defi.claimFaucet();
        vm.prank(alice); defi.addLiquidity(1, 2000 ether);
        assertEq(defi.lpShares(alice, 1), 1995 ether, "lp shares net of 0.25% platform fee");
        (uint256 usdRes, uint256 stockRes, uint256 total,) = defi.poolInfo(1);
        assertEq(usdRes, 997.5 ether, "pool usd half of net");
        assertEq(stockRes, 9.975 ether, "pool stock half at $100");
        assertEq(total, 1995 ether, "pool total shares");
        // bob swaps, fee grows pool
        vm.prank(bob); defi.claimFaucet();
        vm.prank(bob); defi.swapBuy(1, 1000 ether, 0, block.timestamp + 1 days);
        vm.prank(alice); defi.removeLiquidity(1, 1995 ether);
        assertEq(defi.lpShares(alice, 1), 0, "lp burned");
        assertEq(defi.paperUsd(alice), 8_000 ether + 973.05625 ether, "usd out net platform fee + penalty");
        assertEq(defi.stockBalance(alice, 1), 9.975 ether, "stock out");
        assertEq(defi.grantsPool(), 19.955 ether, "1% early penalty to grants, not platform");
    }

    function testStakeAccruesPoints() public {
        vm.prank(alice); defi.claimFaucet();
        vm.prank(alice); defi.swapBuy(2, 1000 ether, 0, block.timestamp + 1 days); // 9.97 shares, ~$997 value
        vm.prank(alice); defi.stakeStock(2, 9.97 ether);
        assertEq(defi.staked(alice, 2), 9.945075 ether, "staked net 0.25% platform fee");
        assertEq(defi.stockBalance(alice, 2), 0, "moved to stake");
        uint256 before = defi.points(alice);
        vm.warp(block.timestamp + 10 days);
        // ~$995 staked value, 1 point per $1 per day => ~9945 in 10 days
        uint256 pending = defi.pendingPoints(alice);
        assertPoolEq(pending, 1_000_000, "sole staker takes whole 100k/day pool for 10 days");
        vm.prank(alice); defi.claimPoints();
        assertGt(defi.points(alice), before + 900_000, "stake points claimed");
        vm.prank(alice); defi.unstakeStock(2, 9.945075 ether);
        assertGt(defi.stockBalance(alice, 2), 9.8 ether, "unstaked back net fees");
        assertGt(defi.grantsPool(), 0, "day-10 penalty to grants");
    }

    function testVaultDepositWithdrawAccrual() public {
        vm.prank(alice); defi.claimFaucet();
        vm.prank(alice); defi.vaultDeposit(4000 ether);
        assertEq(defi.vaultBalance(alice), 3990 ether, "vault bal net 0.25%");
        assertEq(defi.paperUsd(alice), 6_000 ether, "usd after deposit");
        vm.warp(block.timestamp + 10 days);
        // sole vault holder takes the whole fixed pool: 100k/day, 10 days
        assertPoolEq(defi.pendingPoints(alice), 1_000_000, "vault sole holder pool");
        vm.prank(alice); defi.vaultWithdraw(3990 ether);
        assertEq(defi.paperUsd(alice), 9980.025 ether, "usd back net both 0.25% fees");
        assertPoolEq(defi.points(alice), 1_000_000, "vault points banked on withdraw");
    }

    function testLpPointsAccrual() public {
        vm.prank(alice); defi.claimFaucet();
        vm.prank(alice); defi.addLiquidity(3, 1000 ether);
        vm.warp(block.timestamp + 5 days);
        // sole LP takes the whole fixed pool: 100k/day, 5 days
        assertPoolEq(defi.pendingPoints(alice), 500_000, "lp sole holder pool");
    }

    function testLeaderboardAndUsers() public {
        vm.prank(alice); defi.claimFaucet();
        vm.prank(bob); defi.claimFaucet();
        vm.prank(bob); defi.checkIn();
        assertEq(defi.userCount(), 2, "two users");
        (address[] memory addrs, uint256[] memory pts) = defi.leaderboard();
        assertEq(addrs.length, 2, "board size");
        assertEq(pts[0], 0, "alice pts");
        assertEq(pts[1], 500, "bob pts streak day1 only");
    }

    function testOwnerSetPrice() public {
        _setPriceGradual(0, 250 ether);
        (,,, uint256 price) = defi.poolInfo(0);
        assertEq(price, 250 ether, "price updated");
        vm.prank(alice); vm.expectRevert(); defi.setPrice(0, 1 ether);
    }

    function testPlatformFeeEveryAction() public {
        vm.prank(alice); defi.claimFaucet();
        vm.prank(alice); defi.swapBuy(0, 1000 ether, 0, block.timestamp + 1 days); // platform 2.5
        assertEq(defi.platformFees(), 2.5 ether, "swap platform 0.25%");
        vm.prank(alice); defi.addLiquidity(1, 2000 ether); // +5
        assertEq(defi.platformFees(), 7.5 ether, "lp add platform 0.25%");
        vm.prank(alice); defi.vaultDeposit(1000 ether); // +2.5, vault 997.5
        assertEq(defi.vaultBalance(alice), 997.5 ether, "vault farmer keeps 99.75%");
        vm.prank(alice); defi.vaultWithdraw(997.5 ether); // +2.49375
        assertEq(defi.platformFees(), 12.49375 ether, "vault both ways platform 0.25%");
        vm.prank(alice); defi.stakeStock(0, 9.97 ether); // value 997, +2.4925
        assertEq(defi.platformFees(), 14.98625 ether, "stake platform 0.25%");
        uint256 grantsBefore = defi.grantsPool();
        { uint256 amt = defi.staked(alice, 0); vm.prank(alice); defi.unstakeStock(0, amt); }
        assertGt(defi.platformFees(), 14.98625 ether, "unstake platform 0.25%");
        assertGt(defi.grantsPool(), grantsBefore, "unstake penalty to grants");
        { uint256 sh = defi.lpShares(alice, 1); vm.prank(alice); defi.removeLiquidity(1, sh); }
        assertGt(defi.grantsPool(), grantsBefore, "lp remove penalty to grants");
    }

    function testPenaltyZeroAfter30Days() public {
        vm.prank(alice); defi.claimFaucet();
        vm.prank(alice); defi.swapBuy(0, 1000 ether, 0, block.timestamp + 1 days);
        vm.prank(alice); defi.stakeStock(0, 9.97 ether);
        vm.warp(block.timestamp + 30 days);
        assertEq(defi.penaltyBps(block.timestamp - 30 days), 0, "penalty 0 at day 30");
        uint256 grantsBefore = defi.grantsPool();
        { uint256 amt = defi.staked(alice, 0); vm.prank(alice); defi.unstakeStock(0, amt); }
        assertEq(defi.grantsPool(), grantsBefore, "no penalty after 30 days");
        // LP side
        vm.prank(bob); defi.claimFaucet();
        _refreshPrices();
        vm.prank(bob); defi.addLiquidity(1, 2000 ether);
        vm.warp(block.timestamp + 31 days);
        { uint256 sh = defi.lpShares(bob, 1); vm.prank(bob); defi.removeLiquidity(1, sh); }
        assertEq(defi.grantsPool(), grantsBefore, "no LP penalty after 30 days");
    }

    function testPenaltyTiersAndGrantsRules() public {
        assertEq(defi.penaltyBps(block.timestamp), 100, "1% before day 7");
        vm.warp(block.timestamp + 18 days + 12 hours);
        // age 18.5d: 100 * 11.5 / 23 = 50 bps
        assertEq(defi.penaltyBps(block.timestamp - 18 days - 12 hours), 50, "0.5% midway");
        // fund grants via early unstake
        _refreshPrices();
        vm.prank(alice); defi.claimFaucet();
        vm.prank(alice); defi.swapBuy(0, 1000 ether, 0, block.timestamp + 1 days);
        vm.prank(alice); defi.stakeStock(0, 9.97 ether);
        { uint256 amt = defi.staked(alice, 0); vm.prank(alice); defi.unstakeStock(0, amt); }
        uint256 pool = defi.grantsPool();
        assertGt(pool, 9 ether, "grants pool funded by penalty");
        // grant rules: roles separated, timelock, cap, recipient exclusions
        address executor = address(0xE1E1);
        defi.setGrantRoles(address(this), executor);
        vm.expectRevert(); defi.proposeGrant(bob, 1001 ether, 1); // over cap
        vm.expectRevert(); defi.proposeGrant(address(this), 1 ether, 1); // proposer/owner excluded
        vm.expectRevert(); defi.proposeGrant(executor, 1 ether, 1); // executor excluded
        vm.prank(alice); vm.expectRevert(); defi.proposeGrant(bob, 1 ether, 1); // only proposer
        uint256 id = defi.proposeGrant(bob, 5 ether, 1);
        vm.expectRevert(); defi.executeGrant(id); // owner cannot execute
        vm.prank(executor); vm.expectRevert(); defi.executeGrant(id); // timelock 48h
        vm.warp(block.timestamp + 48 hours);
        uint256 bobBefore = defi.paperUsd(bob);
        vm.prank(executor); defi.executeGrant(id);
        assertEq(defi.paperUsd(bob), bobBefore + 5 ether, "grant paid to recipient");
        assertEq(defi.grantsPool(), pool - 5 ether, "grant leaves grants pool");
        vm.prank(executor); vm.expectRevert(); defi.executeGrant(id); // no double execute
    }

    function testChurnFarmLosesToHeldPosition() public {
        // farmer: 20 wash swap round trips + 20 LP add-remove churn, same day
        vm.prank(alice); defi.claimFaucet();
        for (uint256 i = 0; i < 20; i++) {
            vm.prank(alice); defi.swapBuy(0, 1000 ether, 0, block.timestamp + 1 days);
            uint256 sh = defi.stockBalance(alice, 0);
            vm.prank(alice); defi.swapSell(0, sh, 0, block.timestamp + 1 days);
            vm.prank(alice); defi.addLiquidity(1, 1000 ether);
            uint256 lp = defi.lpShares(alice, 1);
            vm.prank(alice); defi.removeLiquidity(1, lp);
            uint256 sh2 = defi.stockBalance(alice, 1);
            if (sh2 > 0) { vm.prank(alice); defi.swapSell(1, sh2, 0, block.timestamp + 1 days); }
        }
        uint256 farmPts = defi.points(alice) + defi.pendingPoints(alice);
        assertEq(farmPts, 0, "churn earns zero points");
        // holder: same $1000 LP held 30 days
        vm.prank(bob); defi.claimFaucet();
        vm.prank(bob); defi.addLiquidity(1, 1000 ether);
        vm.warp(block.timestamp + 30 days);
        uint256 heldPts = defi.pendingPoints(bob);
        assertGt(heldPts, 50000, "held LP accrues real points");
        assertGt(heldPts, farmPts + 50000, "held beats churn by far");
    }

    function testDustOldPositionCannotAgePenalty() public {
        vm.prank(alice); defi.claimFaucet();
        vm.prank(alice); defi.swapBuy(0, 10000 ether, 0, block.timestamp + 1 days);
        vm.prank(alice); defi.stakeStock(0, 0.01 ether); // dust stake
        vm.warp(block.timestamp + 31 days);
        _refreshPrices();
        uint256 rest = defi.stockBalance(alice, 0);
        vm.prank(alice); defi.stakeStock(0, rest); // large top-up, weighted age ~now
        uint256 grantsBefore = defi.grantsPool();
        uint256 amt = defi.staked(alice, 0);
        vm.prank(alice); defi.unstakeStock(0, amt);
        assertGt(defi.grantsPool(), grantsBefore + 90 ether, "penalty applies to young weighted position");
    }

    function testPriceGuards() public {
        vm.prank(alice); defi.claimFaucet();
        // deviation cap 20%: 100 -> 121 reverts, 120 ok
        vm.expectRevert(); defi.setPrice(0, 121 ether);
        defi.setPrice(0, 120 ether);
        // minOut guard
        vm.prank(alice); vm.expectRevert(); defi.swapBuy(0, 1000 ether, 100 ether, block.timestamp + 1 days);
        // deadline guard
        vm.prank(alice); vm.expectRevert(); defi.swapBuy(0, 1000 ether, 0, block.timestamp - 1);
        // staleness guard after 7 days without update
        vm.warp(block.timestamp + 7 days + 1);
        vm.prank(alice); vm.expectRevert(); defi.swapBuy(0, 1000 ether, 0, block.timestamp + 1 days);
        vm.prank(alice); vm.expectRevert(); defi.addLiquidity(0, 1000 ether);
        // fresh update unblocks (within deviation)
        defi.setPrice(0, 120 ether);
        vm.prank(alice); defi.swapBuy(0, 1000 ether, 0, block.timestamp + 1 days);
        assertGt(defi.stockBalance(alice, 0), 0, "swap works after price refresh");
    }

    function testLeaderboardPagination() public {
        vm.prank(alice); defi.claimFaucet();
        vm.prank(bob); defi.claimFaucet();
        (address[] memory a, uint256[] memory pts, uint256 total) = defi.leaderboardPage(0, 1);
        assertEq(total, 2, "total users");
        assertEq(a.length, 1, "page size 1");
        (address[] memory a2,,) = defi.leaderboardPage(1, 10);
        assertEq(a2.length, 1, "second page remainder");
        (address[] memory a3,,) = defi.leaderboardPage(5, 10);
        assertEq(a3.length, 0, "past end empty");
        assertEq(pts[0], 0, "no faucet points on board");
    }

    function testBadStockReverts() public {
        vm.prank(alice); defi.claimFaucet();
        vm.prank(alice); vm.expectRevert(); defi.swapBuy(13, 100 ether, 0, block.timestamp + 1 days);
    }

    function testPoolProRataTwoUsers() public {
        // alice vault $3,000 in (net 2992.5, weight 2992.5), bob vault
        // $1,000 in (net 997.5, weight 997.5). Share 75/25 of 100k/day.
        vm.prank(alice); defi.claimFaucet();
        vm.prank(alice); defi.vaultDeposit(3000 ether);
        vm.prank(bob); defi.claimFaucet();
        vm.prank(bob); defi.vaultDeposit(1000 ether);
        assertEq(defi.estimatedPointsPerDay(alice), 75_000, "alice est 75k/day");
        assertEq(defi.estimatedPointsPerDay(bob), 25_000, "bob est 25k/day");
        (uint256 pool,, uint256 totalW, uint256 shareBps,) = defi.pointsPoolInfo(alice);
        assertEq(pool, 100_000, "daily pool fixed");
        assertEq(totalW, 3990 ether, "total weight");
        assertEq(shareBps, 7500, "alice share 75%");
        vm.warp(block.timestamp + 2 days);
        assertPoolEq(defi.pendingPoints(alice), 150_000, "alice 2 days pro-rata");
        assertPoolEq(defi.pendingPoints(bob), 50_000, "bob 2 days pro-rata");
        // total distribution equals the pool, nothing minted beyond it
        assertPoolEq(defi.pendingPoints(alice) + defi.pendingPoints(bob), 200_000, "2 days pool total");
    }

    function testPoolDilutionWhenTvlRises() public {
        vm.prank(alice); defi.claimFaucet();
        vm.prank(alice); defi.vaultDeposit(1000 ether);
        assertEq(defi.estimatedPointsPerDay(alice), 100_000, "alone takes pool");
        // whale arrives with 9x the vault: alice per-day falls to 10k,
        // whale gets 90k absolute at the same per-dollar rate
        address whale = address(0xBEEF);
        vm.prank(whale); defi.claimFaucet();
        vm.warp(block.timestamp + 1 days);
        vm.prank(whale); defi.claimFaucet();
        vm.prank(whale); defi.vaultDeposit(9000 ether);
        assertEq(defi.estimatedPointsPerDay(alice), 10_000, "diluted to 10k/day");
        assertEq(defi.estimatedPointsPerDay(whale), 90_000, "whale 90k/day absolute");
        vm.warp(block.timestamp + 1 days);
        assertPoolEq(defi.pendingPoints(alice), 110_000, "100k alone day + 10k shared day");
        assertPoolEq(defi.pendingPoints(whale), 90_000, "whale first shared day");
    }

    function testPoolMultiplierWeights() public {
        // same $1,000 in each: LP weight 4x USD, stake 2x, vault 1x
        // (x2 scale), so pool shares run 4:2:1
        vm.prank(alice); defi.claimFaucet();
        vm.prank(alice); defi.addLiquidity(0, 1000 ether); // net 997.5, w 3990
        vm.prank(bob); defi.claimFaucet();
        vm.prank(bob); defi.vaultDeposit(4000 ether); // net 3990, w 3990
        assertEq(defi.userWeight(alice), defi.userWeight(bob), "LP 1000 weighs same as vault 4000");
        address carol = address(0xCA401);
        vm.prank(carol); defi.claimFaucet();
        vm.prank(carol); defi.swapBuy(1, 2000 ether, 0, block.timestamp + 1 days);
        uint256 sh = defi.stockBalance(carol, 1);
        vm.prank(carol); defi.stakeStock(1, sh); // about $1985 entry, w about 3970
        assertGt(defi.userWeight(carol), 3900 ether, "stake weight about 2x entry USD");
        vm.warp(block.timestamp + 3 days);
        uint256 total = defi.pendingPoints(alice) + defi.pendingPoints(bob) + defi.pendingPoints(carol);
        assertPoolEq(total, 300_000, "3 days pool fully split, no extra minted");
    }

    function testPoolChurnEarnsNothing() public {
        vm.prank(bob); defi.claimFaucet();
        vm.prank(bob); defi.vaultDeposit(1000 ether); // holder sets total weight
        vm.prank(alice); defi.claimFaucet();
        for (uint256 i = 0; i < 10; i++) {
            vm.prank(alice); defi.vaultDeposit(1000 ether);
            uint256 bal = defi.vaultBalance(alice);
            vm.prank(alice); defi.vaultWithdraw(bal);
            vm.prank(alice); defi.addLiquidity(1, 1000 ether);
            uint256 lp = defi.lpShares(alice, 1);
            vm.prank(alice); defi.removeLiquidity(1, lp);
        }
        assertEq(defi.points(alice) + defi.pendingPoints(alice), 0, "same-block churn earns zero");
        assertEq(defi.userWeight(alice), 0, "churn leaves no weight");
        vm.warp(block.timestamp + 1 days);
        assertPoolEq(defi.pendingPoints(bob), 100_000, "holder takes the day pool");
    }

    function testSmallShareFractionCarries() public {
        // alice tiny vault vs bob huge vault: alice share is a fraction
        // of a point per day at first, fractions carry across claims
        vm.prank(bob); defi.claimFaucet();
        vm.warp(block.timestamp + 1 days);
        vm.prank(bob); defi.claimFaucet();
        vm.prank(bob); defi.vaultDeposit(19980 ether); // net 19930.05
        vm.prank(alice); defi.claimFaucet();
        vm.prank(alice); defi.vaultDeposit(20 ether); // net 19.95, share about 0.1%
        uint256 est = defi.estimatedPointsPerDay(alice);
        assertGt(est, 90, "small holder still earns about 100/day");
        vm.warp(block.timestamp + 10 days);
        uint256 p = defi.pendingPoints(alice);
        assertGt(p, 900, "10 days small share accrues");
        vm.prank(alice); defi.claimPoints();
        assertEq(defi.points(alice), p, "claimed equals pending");
    }
}
