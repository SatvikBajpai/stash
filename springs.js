// Stash v3 — Spring Physics Animation Engine

class Spring {
  constructor({ stiffness = 0.15, damping = 0.7, mass = 1 } = {}) {
    this.stiffness = stiffness;
    this.damping = damping;
    this.mass = mass;
    this.position = 0;
    this.velocity = 0;
    this.target = 0;
    this.threshold = 0.01;
    this.onUpdate = null;
    this.onComplete = null;
    this._animating = false;
    this._rafId = null;
  }

  setTarget(target) {
    this.target = target;
    if (!this._animating) this._start();
  }

  setPosition(pos) {
    this.position = pos;
    this.velocity = 0;
  }

  _start() {
    this._animating = true;
    this._lastTime = performance.now();
    this._tick();
  }

  _tick() {
    const now = performance.now();
    const dt = Math.min((now - this._lastTime) / 1000, 0.064); // cap at ~16fps min
    this._lastTime = now;

    const displacement = this.position - this.target;
    const springForce = -this.stiffness * displacement;
    const dampingForce = -this.damping * this.velocity;
    const acceleration = (springForce + dampingForce) / this.mass;

    this.velocity += acceleration * dt * 60; // normalize to 60fps
    this.position += this.velocity * dt * 60;

    if (this.onUpdate) this.onUpdate(this.position);

    if (Math.abs(this.velocity) < this.threshold && Math.abs(displacement) < this.threshold) {
      this.position = this.target;
      this.velocity = 0;
      this._animating = false;
      if (this.onUpdate) this.onUpdate(this.position);
      if (this.onComplete) this.onComplete();
      return;
    }

    this._rafId = requestAnimationFrame(() => this._tick());
  }

  stop() {
    this._animating = false;
    if (this._rafId) cancelAnimationFrame(this._rafId);
  }

  get isAnimating() {
    return this._animating;
  }
}

class Spring2D {
  constructor(opts = {}) {
    this.x = new Spring(opts);
    this.y = new Spring(opts);
    this.onUpdate = null;
    this.onComplete = null;

    this.x.onUpdate = () => {
      if (this.onUpdate) this.onUpdate(this.x.position, this.y.position);
    };
    this.y.onUpdate = () => {
      if (this.onUpdate) this.onUpdate(this.x.position, this.y.position);
    };

    let checkComplete = () => {
      if (!this.x.isAnimating && !this.y.isAnimating && this.onComplete) {
        this.onComplete();
      }
    };
    this.x.onComplete = checkComplete;
    this.y.onComplete = checkComplete;
  }

  setTarget(x, y) {
    this.x.setTarget(x);
    this.y.setTarget(y);
  }

  setPosition(x, y) {
    this.x.setPosition(x);
    this.y.setPosition(y);
  }

  stop() {
    this.x.stop();
    this.y.stop();
  }
}

// Utility: animate an element with spring physics to a target transform
function springAnimate(el, { fromX = 0, fromY = 0, toX = 0, toY = 0, stiffness = 0.12, damping = 0.65 } = {}) {
  return new Promise(resolve => {
    const spring = new Spring2D({ stiffness, damping });
    spring.setPosition(fromX, fromY);
    spring.onUpdate = (x, y) => {
      el.style.transform = `translate(${x}px, ${y}px)`;
    };
    spring.onComplete = () => {
      el.style.transform = `translate(${toX}px, ${toY}px)`;
      resolve();
    };
    spring.setTarget(toX, toY);
  });
}

if (typeof window !== 'undefined') {
  window.StashSprings = { Spring, Spring2D, springAnimate };
}
