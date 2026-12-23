export {};
declare global {
  interface Window {
    __metamask: { connected: boolean; sent: unknown[] };
  }
}
