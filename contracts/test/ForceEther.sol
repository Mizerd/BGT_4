// SPDX-License-Identifier: GPL-3.0-only
pragma solidity 0.8.28;

contract ForceEther {
    constructor(address payable target) payable {
        selfdestruct(target);
    }
}
