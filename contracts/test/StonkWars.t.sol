// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {StonkWars} from "../src/StonkWars.sol";
contract StonkWarsTest {
    StonkWars w;
    function setUp() public { w = new StonkWars(); }
    function testPick() public { w.registerPick(2); require(w.backers(1,2)==1,"count"); }
    function testDoublePickReverts() public { w.registerPick(1); try w.registerPick(3){revert("no");}catch{} }
    function testBadAgentReverts() public { try w.registerPick(5){revert("no");}catch{} }
    function testSettleAndClaim() public {
        w.registerPick(4);
        int256[5] memory r = [int256(10),-50,120,0,999];
        w.settle(r); require(w.winningAgent()==4,"winner");
        w.claimPoints(); require(w.points(address(this))==1100,"points");
    }
    function testLoserNoPoints() public {
        w.registerPick(0); int256[5] memory r=[int256(0),5,0,0,0]; w.settle(r);
        try w.claimPoints(){revert("no");}catch{}
    }
}
