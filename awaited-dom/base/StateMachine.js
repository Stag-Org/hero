"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.setStorageSymbol = setStorageSymbol;
exports.default = StateMachine;
let stateStorageSymbol = Symbol.for('noderdom/StateMachine');
function setStorageSymbol(storageSymbol) {
    stateStorageSymbol = storageSymbol;
}
function StateMachine() {
    function setState(instance, properties) {
        // cast: TypeScript 4.8+ no longer treats an unconstrained IProperties as an object (the only change from the
        // generated 1.4.2 source)
        const object = getState(instance);
        Object.assign(object, properties);
        instance[stateStorageSymbol] = object;
    }
    function getState(instance) {
        if (!instance)
            return {};
        return instance[stateStorageSymbol] || {};
    }
    return { getState, setState };
}
//# sourceMappingURL=StateMachine.js.map