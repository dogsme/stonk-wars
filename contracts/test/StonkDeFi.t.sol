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

    function testCheckInDaily() public {
        vm.prank(alice); defi.checkIn();
        assertEq(defi.points(alice), 100, "checkin points");
        vm.prank(alice); vm.expectRevert(); defi.checkIn();
        vm.warp(block.timestamp + 1 days + 1);
        vm.prank(alice); defi.checkIn();
        assertEq(defi.points(alice), 200, "checkin day2");
    }

    function testSwapBuySell() public {
        vm.prank(alice); defi.claimFaucet();
        vm.prank(alice); defi.swapBuy(0, 1000 ether);
        // fee 0.3% = $3, net $997 at $100 = 9.97 shares
        assertEq(defi.stockBalance(alice, 0), 9.97 ether, "shares bought");
        assertEq(defi.paperUsd(alice), 9_000 ether, "usd after buy");
        (uint256 usdRes,,,) = defi.poolInfo(0);
        assertEq(usdRes, 3 ether, "fee to pool");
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
        assertEq(defi.lpShares(alice, 1), 2000 ether, "lp shares");
        (uint256 usdRes, uint256 stockRes, uint256 total,) = defi.poolInfo(1);
        assertEq(usdRes, 1000 ether, "pool usd half");
        assertEq(stockRes, 10 ether, "pool stock half at $100");
        assertEq(total, 2000 ether, "pool total shares");
        // bob swaps, fee grows pool
        vm.prank(bob); defi.claimFaucet();
        vm.prank(bob); defi.swapBuy(1, 1000 ether);
        vm.prank(alice); defi.removeLiquidity(1, 2000 ether);
        assertEq(defi.lpShares(alice, 1), 0, "lp burned");
        assertEq(defi.paperUsd(alice), 8_000 ether + 1003 ether, "usd out incl fee");
        assertEq(defi.stockBalance(alice, 1), 10 ether, "stock out");
    }

    function testStakeAccruesPoints() public {
        vm.prank(alice); defi.claimFaucet();
        vm.prank(alice); defi.swapBuy(2, 1000 ether); // 9.97 shares, ~$997 value
        vm.prank(alice); defi.stakeStock(2, 9.97 ether);
        assertEq(defi.staked(alice, 2), 9.97 ether, "staked");
        assertEq(defi.stockBalance(alice, 2), 0, "moved to stake");
        uint256 before = defi.points(alice);
        vm.warp(block.timestamp + 10 days);
        // ~$997 staked, 1pt/$100/day => ~9.97/day => ~99 in 10 days
        uint256 pending = defi.pendingPoints(alice);
        assertGt(pending, 90, "stake pending points");
        vm.prank(alice); defi.claimPoints();
        assertGt(defi.points(alice), before + 90, "stake points claimed");
        vm.prank(alice); defi.unstakeStock(2, 9.97 ether);
        assertEq(defi.stockBalance(alice, 2), 9.97 ether, "unstaked back");
    }

    function testVaultDepositWithdrawAccrual() public {
        vm.prank(alice); defi.claimFaucet();
        vm.prank(alice); defi.vaultDeposit(4000 ether);
        assertEq(defi.vaultBalance(alice), 4000 ether, "vault bal");
        assertEq(defi.paperUsd(alice), 6_000 ether, "usd after deposit");
        vm.warp(block.timestamp + 10 days);
        // $4000 vault, 1pt/$200/day = 20/day = 200 in 10 days
        assertEq(defi.pendingPoints(alice), 200, "vault pending");
        vm.prank(alice); defi.vaultWithdraw(4000 ether);
        assertEq(defi.paperUsd(alice), 10_000 ether, "usd restored");
        assertEq(defi.points(alice), 10 + 200, "vault points banked on withdraw");
    }

    function testLpPointsAccrual() public {
        vm.prank(alice); defi.claimFaucet();
        vm.prank(alice); defi.addLiquidity(3, 1000 ether);
        vm.warp(block.timestamp + 5 days);
        // LP $1000, 1pt/$50/day = 20/day = 100 in 5 days
        assertEq(defi.pendingPoints(alice), 100, "lp pending");
    }

    function testLeaderboardAndUsers() public {
        vm.prank(alice); defi.claimFaucet();
        vm.prank(bob); defi.checkIn();
        assertEq(defi.userCount(), 2, "two users");
        (address[] memory addrs, uint256[] memory pts) = defi.leaderboard();
        assertEq(addrs.length, 2, "board size");
        assertEq(pts[0], 10, "alice pts");
        assertEq(pts[1], 100, "bob pts");
    }

    function testOwnerSetPrice() public {
        defi.setPrice(0, 250 ether);
        (,,, uint256 price) = defi.poolInfo(0);
        assertEq(price, 250 ether, "price updated");
        vm.prank(alice); vm.expectRevert(); defi.setPrice(0, 1 ether);
    }

    function testBadStockReverts() public {
        vm.prank(alice); defi.claimFaucet();
        vm.prank(alice); vm.expectRevert(); defi.swapBuy(13, 100 ether);
    }
}
