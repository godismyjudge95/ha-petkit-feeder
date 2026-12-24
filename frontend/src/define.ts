// Home Assistant's app installs a polyfill for scoped custom element registries,
// which replaces `window.customElements` with a new registry. The integration
// loads this card as an extra module, which can run before the app: on a first
// visit, or after a frontend update, when the app is not cached yet. The card is
// then defined in the old registry only, Home Assistant does not find it, and the
// dashboard shows "Configuration error" until a reload. Found with sim/e2e.py.
//
// The polyfill also defines each of Home Assistant's elements in the native
// registry, so `home-assistant` being defined there means the app has run.

export function defineElement(name: string, element: CustomElementConstructor): void {
  const registry = window.customElements;
  registry.define(name, element);
  void registry.whenDefined("home-assistant").then(() => {
    const current = window.customElements;
    if (current !== registry && !current.get(name)) current.define(name, element);
  });
}
