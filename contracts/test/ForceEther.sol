// SPDX-License-Identifier: GPL-3.0-only
pragma solidity 0.8.28;

contract ForceEther {
    // selfdestruct perveda ETH nekviesdamas gavėjo kodo.
    constructor(address payable gavejas) payable {
        selfdestruct(gavejas);
    }
}
