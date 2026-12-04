// EASCape: the client's own random id for its device (webclient/src/util/DeviceId.ts), sent at login
// beside the RSA block, stored on the session and checked against device_ban (server/login).
// Anything that isn't a UUID is treated as no id.
export function cleanDeviceId(id: string): string {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) ? id : '';
}
