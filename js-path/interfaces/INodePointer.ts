export default interface INodePointer {
  id: number;
  type: string;
  preview?: string;
  iterableIsNodePointers?: boolean;
  // Mixed collections only. Uniform node collections use iterableIsNodePointers.
  iterableNodePointerIndices?: number[];
  iterableItems?: (string | number | boolean | object | INodePointer)[];
}
