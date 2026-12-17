import ICoreResponsePayload from '@stag-org/net/interfaces/ICoreResponsePayload';
import ICoreCommandRequestPayload from '@stag-org/hero-interfaces/ICoreCommandRequestPayload';
import EmittingTransportToCore from '@stag-org/net/lib/EmittingTransportToCore';
import ICoreListenerPayload from '@stag-org/hero-interfaces/ICoreListenerPayload';
import ConnectionToHeroCore from '../connections/ConnectionToHeroCore';
export default class MockConnectionToCore extends ConnectionToHeroCore {
    outgoingSpy: jest.Mock<any, any, any>;
    transport: EmittingTransportToCore;
    constructor(mockMessageFn: (message: ICoreCommandRequestPayload) => ICoreResponsePayload<any, any> | Promise<ICoreResponsePayload<any, any>>);
    fakeEvent(event: ICoreListenerPayload): void;
}
