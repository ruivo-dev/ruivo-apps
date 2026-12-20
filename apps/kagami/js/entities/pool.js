// Fixed-capacity object pool. Objects are created once (up front or lazily
// up to the cap) and recycled, so nothing in a fight allocates per frame.

export class Pool {
  constructor(factory, cap = 512) {
    this.factory = factory;
    this.cap = cap;
    this.items = []; // live objects
    this.free = []; // recycled objects
    this.peak = 0;
  }

  acquire() {
    const o = this.free.length ? this.free.pop() : this.items.length + this.free.length < this.cap ? this.factory() : null;
    if (!o) return null;
    this.items.push(o);
    if (this.items.length > this.peak) this.peak = this.items.length;
    return o;
  }

  // Swap-remove: order does not matter, speed does.
  release(index) {
    const items = this.items;
    const o = items[index];
    items[index] = items[items.length - 1];
    items.pop();
    this.free.push(o);
    return o;
  }

  clear() {
    while (this.items.length) this.free.push(this.items.pop());
    this.peak = 0;
  }

  get size() {
    return this.items.length;
  }
}
