# UserProfile

> UserProfiles are "saved state" of a User that can be restored to later resume a session.

UserProfiles enable you to capture the full browser state of a user after performing a series of activities. You might use this to:
 - resume the state of a "logged-in" user
 - accumulate "usage" behavior for an ongoing profile
 - share browser profiles between Hero instances running on different machines

## Constructor

This "state" is not instantiated, but retrieved from an Hero instance: [hero.exportUserProfile()](../basic-client/hero.md#export-profile).

State is stored for all domains (origins) that are loaded into a window at the time of export. The exported state is JSON with additional type information for IndexedDB complex objects.

When you restore a UserProfile, Hero will restore the Cookies, Dom Storage and IndexedDB records for all domains that are included in the state.

```js
await hero.goto('https://example.org');
const theStoredProfile = await hero.exportUserProfile();

// ... some time later...

// This browser will be instantiated with all the cookies
// dom storage, etc from the prior session.

const heroWithProfile = new Hero({
  userProfile: theStoredProfile,
});
```

## Properties

### cookies

Cookies for all loaded "origins" for the browsing session.

#### **Type**: [`Cookie[]`](../advanced-client/cookie-storage#cookie)

### deviceProfile

An object containing hardware device properties emulated in this userProfile like memory and gpu information.

#### **Type**: `object`
  - deviceMemory `number`. The `navigator.deviceMemory` and `Device-Memory` value of this machine (at most 8 through Chrome 146, up to 32 from Chrome 147).
  - hardwareConcurrency `number`. The number of logical processors (`navigator.hardwareConcurrency`).
  - maxHeapSize `number`. `performance.memory.jsHeapSizeLimit`.
  - deviceStorageTib `number`. The amount of storage space in Tebabites for this machine.
  - deviceId `string`. The real device the GPU, cores, memory, disk and screen come from (an id in [devices.json](../../plugins/default-browser-emulator/devices/devices.json)). Set it alone to choose a device. Values set beside it are kept.
  - webGlParameters `object`. Key value of WebGlParameters to override (ie, { 37445: 'WebGl Vendor' }). Arrays stand for the typed arrays Chrome returns (eg, MAX_VIEWPORT_DIMS). When set, no device is chosen.
  - webGl2Parameters `object`. WebGL 2 values that differ from `webGlParameters`.
  - webGlExtensions `string[]`. The WebGL 1 extensions to report (only those the host's Chrome also has). `webGl2Extensions` does the same for WebGL 2.
  - webGlShaderPrecisionFormats `object`. `[rangeMin, rangeMax, precision]` by `"shaderType,precisionType"`.
  - videoDevice `object { deviceId: string, groupId: string }`. A video device to emulate if none is present, such as on a headless server.

### storage

An object with a key for each "security origin" of a page, and value all the associated [DomStorage](#dom-storage).

#### A `DomStorage` object contains: {#dom-storage}
  - localStorage `[key,value][]`. The `window.localStorage` entries for a given domain.
  - sessionStorage `[key,value][]`. The `window.sessionStorage` entries for a given domain.
  - indexedDB `IndexedDB[]`. An array of the `indexedDB` databases for a given domain with records stored as [typeson](https://github.com/dfahlander/typeson).
  
#### **Type**: `object { [origin: string]: DomStorage }`
  - key `string`. The "security origin" of a page or iFrame as defined by Chrome.
  - value [DomStorage](#dom-storage). The `DomStorage` entry for the given origin.

### userAgentString

The user agent used in this profile. Many sites that track user fingerprint information track the useragent information and expect it to remain the same. You can still override this (eg, to update a browser version) by overriding the `userAgent` parameter when constructing a new [`Hero`](../basic-client/hero.md).

#### **Type** string

