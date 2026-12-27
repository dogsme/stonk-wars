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

    function testFaucetAndCooldown() public {
        vm.prank(alice); defi.claimFaucet();
        assertEq(defi.paperUsd(alice), 10_000 ether, "faucet amount");
        assertEq(defi.points(alice), 10, "faucet points");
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
        vm.prank(alice); defi.claimFaucet(); // 10 pts, 10,000 paper USD
        vm.prank(alice); defi.checkIn(); // streak day 1 = 5 pts, fee $0.01
        assertEq(defi.points(alice), 15, "day1 streak points");
        assertEq(defi.streakDays(alice), 1, "streak day 1");
        assertEq(defi.paperUsd(alice), 10_000 ether - 0.01 ether, "fee deducted");
        assertEq(defi.platformFees(), 0.01 ether, "fee to platform");
        vm.prank(alice); vm.expectRevert(); defi.checkIn(); // double within 20h
        vm.warp(block.timestamp + 24 hours);
        vm.prank(alice); defi.checkIn(); // day 2 = 5 pts
        assertEq(defi.points(alice), 20, "day2 streak points");
        assertEq(defi.platformFees(), 0.02 ether, "platform fees accumulate");
    }

    function testCheckInInsufficientFeeReverts() public {
        vm.prank(bob); vm.expectRevert(); defi.checkIn(); // no paper USD yet
        assertEq(defi.platformFees(), 0, "no fee taken on revert");
    }

    function testStreakTiers() public {
        vm.prank(alice); defi.claimFaucet();
        // pure tier table
        assertEq(defi.pointsForStreakDay(1), 5, "tier d1");
        assertEq(defi.pointsForStreakDay(7), 5, "tier d7");
        assertEq(defi.pointsForStreakDay(8), 7, "tier d8");
        assertEq(defi.pointsForStreakDay(14), 7, "tier d14");
        assertEq(defi.pointsForStreakDay(15), 10, "tier d15");
        assertEq(defi.pointsForStreakDay(21), 10, "tier d21");
        assertEq(defi.pointsForStreakDay(22), 14, "tier d22");
        assertEq(defi.pointsForStreakDay(28), 14, "tier d28");
        assertEq(defi.pointsForStreakDay(29), 20, "tier d29 cap");
        assertEq(defi.pointsForStreakDay(90), 20, "tier cap holds");
        // walk 29 days: 7*5 + 7*7 + 7*10 + 7*14 + 20 = 272, +10 faucet
        _checkInDays(alice, 29);
        assertEq(defi.streakDays(alice), 29, "streak 29");
        assertEq(defi.points(alice), 10 + 272, "streak points total");
        assertEq(defi.platformFees(), 0.29 ether, "29 fees to platform");
    }

    function testStreakResetAfterWindowKeepsPoints() public {
        vm.prank(alice); defi.claimFaucet();
        _checkInDays(alice, 8); // streak 8, points 10 + 7*5 + 7 = 52
        assertEq(defi.points(alice), 52, "points before reset");
        vm.warp(block.timestamp + 36 hours + 1); // last check-in was 24h before warp end... exceed window
        vm.prank(alice); defi.checkIn();
        assertEq(defi.streakDays(alice), 1, "streak reset to day 1");
        assertEq(defi.points(alice), 52 + 5, "old points kept, day1 tier again");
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
        vm.prank(alice); defi.swapBuy(0, 1000 ether);
        vm.prank(alice); defi.stakeStock(0, 9.97 ether);
        defi.setPrice(0, 50 ether); // price halves while staked
        { uint256 amt = defi.staked(alice, 0); vm.prank(alice); defi.unstakeStock(0, amt); }
        vm.warp(block.timestamp + 30 days);
        assertEq(defi.pendingPoints(alice), 0, "no phantom stake accrual");
        // LP side
        vm.prank(bob); defi.claimFaucet();
        vm.prank(bob); defi.addLiquidity(1, 2000 ether);
        defi.setPrice(1, 10 ether);
        { uint256 sh = defi.lpShares(bob, 1); vm.prank(bob); defi.removeLiquidity(1, sh); }
        vm.warp(block.timestamp + 30 days);
        assertEq(defi.pendingPoints(bob), 0, "no phantom LP accrual");
    }

    function testSwapBuySell() public {
        vm.prank(alice); defi.claimFaucet();
        vm.prank(alice); defi.swapBuy(0, 1000 ether);
        // fee 0.3% = $3, net $997 at $100 = 9.97 shares
        assertEq(defi.stockBalance(alice, 0), 9.97 ether, "shares bought");
        assertEq(defi.paperUsd(alice), 9_000 ether, "usd after buy");
        (uint256 usdRes,,,) = defi.poolInfo(0);
        assertEq(usdRes, 0.5 ether, "0.05% swap fee to LP pool");
        assertEq(defi.platformFees(), 2.5 ether, "0.25% swap fee to platform");
        assertEq(defi.points(alice), 10 + 10, "swap points 1 per $100");
        vm.prank(alice); defi.swapSell(0, 9.97 ether);
        // gross $997, fee $2.991, net $994.009
        assertEq(defi.paperUsd(alice), 9_000 ether + 994.009 ether, "usd after sell");
        assertEq(defi.stockBalance(alice, 0), 0, "shares sold");
    }

    function testSwapInsufficientReverts() public {
        vm.prank(alice); vm.expectRevert(); defi.swapBuy(0, 1 ether);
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
        vm.prank(bob); defi.swapBuy(1, 1000 ether);
        vm.prank(alice); defi.removeLiquidity(1, 1995 ether);
        assertEq(defi.lpShares(alice, 1), 0, "lp burned");
        assertEq(defi.paperUsd(alice), 8_000 ether + 973.05625 ether, "usd out net platform fee + penalty");
        assertEq(defi.stockBalance(alice, 1), 9.975 ether, "stock out");
        assertEq(defi.grantsPool(), 19.955 ether, "1% early penalty to grants, not platform");
    }

    function testStakeAccruesPoints() public {
        vm.prank(alice); defi.claimFaucet();
        vm.prank(alice); defi.swapBuy(2, 1000 ether); // 9.97 shares, ~$997 value
        vm.prank(alice); defi.stakeStock(2, 9.97 ether);
        assertEq(defi.staked(alice, 2), 9.945075 ether, "staked net 0.25% platform fee");
        assertEq(defi.stockBalance(alice, 2), 0, "moved to stake");
        uint256 before = defi.points(alice);
        vm.warp(block.timestamp + 10 days);
        // ~$997 staked, 1pt/$100/day => ~9.97/day => ~99 in 10 days
        uint256 pending = defi.pendingPoints(alice);
        assertGt(pending, 90, "stake pending points");
        vm.prank(alice); defi.claimPoints();
        assertGt(defi.points(alice), before + 90, "stake points claimed");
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
        // $4000 vault, 1pt/$200/day = 20/day = 200 in 10 days
        assertEq(defi.pendingPoints(alice), 199, "vault pending");
        vm.prank(alice); defi.vaultWithdraw(3990 ether);
        assertEq(defi.paperUsd(alice), 9980.025 ether, "usd back net both 0.25% fees");
        assertEq(defi.points(alice), 10 + 199, "vault points banked on withdraw");
    }

    function testLpPointsAccrual() public {
        vm.prank(alice); defi.claimFaucet();
        vm.prank(alice); defi.addLiquidity(3, 1000 ether);
        vm.warp(block.timestamp + 5 days);
        // LP $1000, 1pt/$50/day = 20/day = 100 in 5 days
        assertEq(defi.pendingPoints(alice), 99, "lp pending on net pool value");
    }

    function testLeaderboardAndUsers() public {
        vm.prank(alice); defi.claimFaucet();
        vm.prank(bob); defi.claimFaucet();
        vm.prank(bob); defi.checkIn();
        assertEq(defi.userCount(), 2, "two users");
        (address[] memory addrs, uint256[] memory pts) = defi.leaderboard();
        assertEq(addrs.length, 2, "board size");
        assertEq(pts[0], 10, "alice pts");
        assertEq(pts[1], 15, "bob pts faucet + streak day1");
    }

    function testOwnerSetPrice() public {
        defi.setPrice(0, 250 ether);
        (,,, uint256 price) = defi.poolInfo(0);
        assertEq(price, 250 ether, "price updated");
        vm.prank(alice); vm.expectRevert(); defi.setPrice(0, 1 ether);
    }

    function testPlatformFeeEveryAction() public {
        vm.prank(alice); defi.claimFaucet();
        vm.prank(alice); defi.swapBuy(0, 1000 ether); // platform 2.5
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
        vm.prank(alice); defi.swapBuy(0, 1000 ether);
        vm.prank(alice); defi.stakeStock(0, 9.97 ether);
        vm.warp(block.timestamp + 30 days);
        assertEq(defi.penaltyBps(block.timestamp - 30 days), 0, "penalty 0 at day 30");
        uint256 grantsBefore = defi.grantsPool();
        { uint256 amt = defi.staked(alice, 0); vm.prank(alice); defi.unstakeStock(0, amt); }
        assertEq(defi.grantsPool(), grantsBefore, "no penalty after 30 days");
        // LP side
        vm.prank(bob); defi.claimFaucet();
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
        vm.prank(alice); defi.claimFaucet();
        vm.prank(alice); defi.swapBuy(0, 1000 ether);
        vm.prank(alice); defi.stakeStock(0, 9.97 ether);
        { uint256 amt = defi.staked(alice, 0); vm.prank(alice); defi.unstakeStock(0, amt); }
        uint256 pool = defi.grantsPool();
        assertGt(pool, 9 ether, "grants pool funded by penalty");
        // grant rules: cap, recipient not owner, execute pays from pool only
        vm.expectRevert(); defi.proposeGrant(bob, 1001 ether, 1); // over cap
        vm.expectRevert(); defi.proposeGrant(address(this), 1 ether, 1); // owner is test contract
        uint256 id = defi.proposeGrant(bob, 5 ether, 1);
        uint256 bobBefore = defi.paperUsd(bob);
        defi.executeGrant(id);
        assertEq(defi.paperUsd(bob), bobBefore + 5 ether, "grant paid to recipient");
        assertEq(defi.grantsPool(), pool - 5 ether, "grant leaves grants pool");
        vm.expectRevert(); defi.executeGrant(id); // no double execute
    }

    function testBadStockReverts() public {
        vm.prank(alice); defi.claimFaucet();
        vm.prank(alice); vm.expectRevert(); defi.swapBuy(13, 100 ether);
    }
}
