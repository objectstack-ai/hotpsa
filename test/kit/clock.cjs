// Loaded into a server before anything else (NODE_OPTIONS): its clock runs TEST_CLOCK_SHIFT milliseconds off the real one.
const Real = Date;
const shift = Number(process.env.TEST_CLOCK_SHIFT);
const now = () => Real.now() + shift;
globalThis.Date = new Proxy(Real, {
  construct: (target, given, as) => (given.length > 0 ? Reflect.construct(target, given, as) : Reflect.construct(target, [now()], as)),
  apply: () => new Real(now()).toString(),
  get: (target, name) => (name === 'now' ? now : Reflect.get(target, name)),
});
