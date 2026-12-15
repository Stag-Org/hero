let stateStorageSymbol = Symbol.for('noderdom/StateMachine');

export function setStorageSymbol(storageSymbol: symbol): void {
  stateStorageSymbol = storageSymbol;
}

export default function StateMachine<IClass extends object, IProperties>() {
  function setState(instance: IClass, properties: Partial<IProperties>): void {
    // cast: TypeScript 4.8+ no longer treats an unconstrained IProperties as an object (the only change from the
    // generated 1.4.2 source)
    const object = getState(instance) as Record<string, any>;
    Object.assign(object, properties);

    (instance as any)[stateStorageSymbol] = object;
  }

  function getState(instance: IClass): IProperties {
    if (!instance) return {} as any;
    return (instance as any)[stateStorageSymbol] || {};
  }

  return { getState, setState };
}
