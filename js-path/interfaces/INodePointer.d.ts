export default interface INodePointer {
    id: number;
    type: string;
    preview?: string;
    iterableIsNodePointers?: boolean;
    iterableNodePointerIndices?: number[];
    iterableItems?: (string | number | boolean | object | INodePointer)[];
}
