"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.linuxFlaggedFeatures = void 0;
exports.shouldEnableLinuxFlaggedFeatures = shouldEnableLinuxFlaggedFeatures;
exports.linuxFlaggedFeaturesLaunchArg = linuxFlaggedFeaturesLaunchArg;
exports.splitPolyfillForNativeFeatures = splitPolyfillForNativeFeatures;
/**
 * Web APIs that Chrome ships on Windows and macOS but keeps behind a runtime flag on Linux (#98).
 *
 * The emulator used to add them to Linux pages as JavaScript polyfills, which a page can tell from Chrome's own
 * functions (`class extends`, prototype cycles). On a Linux host Hero now starts Chrome with these features turned
 * on, so the page gets Chrome's real interfaces, in the same order as on Windows and macOS. A profile that lacks one
 * gets Chrome's deleted instead.
 *
 * Only features Chrome exposes to pages alone, not to workers, belong here. Launch flags are per browser, and one
 * browser serves sessions of several operating systems, so a feature that one of them lacks has to be deleted, but
 * in a worker Chrome installs flagged interfaces after the emulator's script has run. BarcodeDetector (macOS only,
 * and exposed in workers too) stays a polyfill for that reason.
 */
exports.linuxFlaggedFeatures = [
    {
        feature: 'WebBluetooth',
        globals: [
            'Bluetooth',
            'BluetoothCharacteristicProperties',
            'BluetoothDevice',
            'BluetoothRemoteGATTCharacteristic',
            'BluetoothRemoteGATTDescriptor',
            'BluetoothRemoteGATTServer',
            'BluetoothRemoteGATTService',
            'BluetoothUUID',
        ],
        navigator: ['bluetooth'],
    },
    { feature: 'WebShare', globals: [], navigator: ['canShare', 'share'] },
];
const enableBlinkFeaturesPrefix = '--enable-blink-features=';
// The polyfill data is chosen by the host's operating system too (BrowserData), so both follow the same check
function shouldEnableLinuxFlaggedFeatures(platform = process.platform) {
    return platform === 'linux';
}
function linuxFlaggedFeaturesLaunchArg() {
    return `${enableBlinkFeaturesPrefix}${exports.linuxFlaggedFeatures.map(x => x.feature).join(',')}`;
}
const policyListPaths = [
    'window.FeaturePolicy.prototype.features',
    'window.FeaturePolicy.prototype.allowedFeatures',
];
/**
 * Splits the profile's polyfill for a Chrome that has the flagged features natively: the polyfill without what
 * Chrome now provides, and the features the profile doesn't have, for the native-features script to delete.
 * Returns new arrays: the loaded data is shared between sessions.
 */
function splitPolyfillForNativeFeatures(polyfill) {
    const names = new Set();
    for (const { globals, navigator } of exports.linuxFlaggedFeatures) {
        for (const name of [...globals, ...navigator])
            names.add(name);
    }
    const isFeatureItem = (item) => ['window', 'window.Navigator.prototype', 'window.navigator'].includes(item.path) &&
        names.has(item.propertyName);
    const add = polyfill?.add ?? [];
    const addedNames = new Set(add.filter(isFeatureItem).map(x => x.propertyName));
    const nativeFeatures = {
        deleteGlobals: [],
        deleteFromNavigator: [],
    };
    for (const { globals, navigator } of exports.linuxFlaggedFeatures) {
        const profileHasIt = [...globals, ...navigator].some(x => addedNames.has(x));
        if (profileHasIt)
            continue;
        nativeFeatures.deleteGlobals.push(...globals);
        nativeFeatures.deleteFromNavigator.push(...navigator);
    }
    // With the features on, Chrome's permissions policy lists (features(), allowedFeatures()) are the same as on
    // Windows and macOS: the recorded lists only differed by the flagged features' policies (measured on Chrome 158
    // for all seven profiles; nativeFeatures.test.ts compares them in a session).
    // A Linux server has no Bluetooth adapter, so Chrome's getAvailability() answers false. A profile recorded on a
    // machine with one (every Mac) answers true: that answer stays.
    const modify = (polyfill?.modify ?? []).filter(x => !policyListPaths.includes(x.path));
    const bluetooth = add.find(x => x.path === 'window' && x.propertyName === 'Bluetooth');
    const availabilityKey = '_$otherInvocationAsync.window.navigator.bluetooth.getAvailability';
    if (bluetooth?.property?.prototype?.getAvailability?.[availabilityKey] === true) {
        modify.push({
            path: 'window.Bluetooth.prototype.getAvailability',
            propertyName: availabilityKey,
            property: true,
        });
    }
    return {
        polyfill: {
            add: add.filter(x => !isFeatureItem(x)),
            remove: (polyfill?.remove ?? []).filter(x => !isFeatureItem(x)),
            modify,
            // Chrome puts the native interfaces where Windows and macOS have them, so reorders around them go
            reorder: (polyfill?.reorder ?? []).filter(x => ![x.propertyName, x.prevProperty, x.throughProperty].some(name => names.has(name))),
        },
        nativeFeatures,
    };
}
//# sourceMappingURL=linuxFlaggedFeatures.js.map