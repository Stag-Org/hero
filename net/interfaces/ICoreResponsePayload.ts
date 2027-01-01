import IApiHandlers, { IApiSpec } from './IApiHandlers';

export default interface ICoreResponsePayload<
  ApiHandlers extends IApiHandlers,
  Api extends keyof IApiSpec<ApiHandlers>,
> {
  responseId: string;
  /** A successful handler returned an Error. Unmarked Error payloads remain failures. */
  errorAsData?: true;
  data: IApiSpec<ApiHandlers>[Api]['result'];
}
