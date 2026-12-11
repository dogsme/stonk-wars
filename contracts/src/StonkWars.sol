// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title StonkWars — back an AI agent champion, points only, no money at stake.
/// @notice Paper-trading game for Base Stocks Maxxing. Picks are recorded on
/// Base Sepolia; settlement awards points based on final paper NAV ranking.
contract StonkWars {
    uint8 public constant AGENT_COUNT = 5;
    address public immutable owner;
    uint256 public seasonId;
    bool public seasonOpen;
    uint8 public winningAgent; // valid only after settle
    bool public settled;

    struct Pick { uint8 agentId; uint256 season; uint256 pickedAt; bool exists; }
    mapping(address => Pick) public picks;
    mapping(uint256 => mapping(uint8 => uint256)) public backers; // season => agent => count
    mapping(address => uint256) public points;

    event SeasonStarted(uint256 indexed season);
    event PickRegistered(address indexed backer, uint8 indexed agentId, uint256 indexed season);
    event SeasonSettled(uint256 indexed season, uint8 winningAgent, int256 winningReturnBps);
    event PointsClaimed(address indexed backer, uint256 amount);

    error NotOwner(); error SeasonClosed(); error BadAgent(); error AlreadyPicked(); error NotSettled(); error NoPoints();

    constructor() { owner = msg.sender; seasonId = 1; seasonOpen = true; emit SeasonStarted(1); }

    function registerPick(uint8 agentId) external {
        if (!seasonOpen) revert SeasonClosed();
        if (agentId >= AGENT_COUNT) revert BadAgent();
        Pick storage p = picks[msg.sender];
        if (p.exists && p.season == seasonId) revert AlreadyPicked();
        picks[msg.sender] = Pick(agentId, seasonId, block.timestamp, true);
        backers[seasonId][agentId]++;
        emit PickRegistered(msg.sender, agentId, seasonId);
    }

    /// @param finalNavBps agent paper returns in bps vs $10k start, index = agentId
    function settle(int256[5] calldata finalNavBps) external {
        if (msg.sender != owner) revert NotOwner();
        if (!seasonOpen) revert SeasonClosed();
        uint8 best = 0;
        for (uint8 i = 1; i < AGENT_COUNT; i++) if (finalNavBps[i] > finalNavBps[best]) best = i;
        winningAgent = best; settled = true; seasonOpen = false;
        emit SeasonSettled(seasonId, best, finalNavBps[best]);
    }

    function claimPoints() external {
        if (!settled) revert NotSettled();
        Pick storage p = picks[msg.sender];
        if (!p.exists || p.season != seasonId || p.agentId != winningAgent) revert NoPoints();
        uint256 n = backers[seasonId][winningAgent];
        uint256 award = n == 0 ? 1000 : 1000 / n + 100;
        p.exists = false;
        points[msg.sender] += award;
        emit PointsClaimed(msg.sender, award);
    }

    function startNextSeason() external {
        if (msg.sender != owner) revert NotOwner();
        seasonId++; seasonOpen = true; settled = false;
        emit SeasonStarted(seasonId);
    }

    function backerCounts(uint256 season) external view returns (uint256[5] memory c) {
        for (uint8 i = 0; i < AGENT_COUNT; i++) c[i] = backers[season][i];
    }
}
