// Sfondi animati delle carte del Survivor: ognuno richiama il suo potenziamento.
// Tutto in coordinate locali (0, 0 = centro della carta) e dentro un solo Graphics, cosi'
// segue la carta quando gira, si solleva o sparisce. Le particelle restano nei bordi da sole.

// fascia del testo (y locali): li' le particelle si attenuano per non disturbare la lettura
const TEXT_TOP = -24;
const TEXT_BOTTOM = 54;
const TEXT_DIM = 0.35;
const rand = (a, b) => a + Math.random() * (b - a);

/** base: colore della carta; glow: alone dal basso; border: bordo; title: colore del titolo */
export const CARD_THEMES = {
  hp: { base: 0x17261b, glow: 0x2f9e4a, border: 0x6fdc84, title: 0x8ff0a0 },
  speed: { base: 0x2a2119, glow: 0x9a6a3a, border: 0xe0b07a, title: 0xf5cf9c },
  bulletSpeed: { base: 0x1b1d33, glow: 0x4a55b0, border: 0x98a4ff, title: 0xbcc5ff },
  ammo: { base: 0x271a2b, glow: 0x9a3aa0, border: 0xf08cf5, title: 0xf7b4fa },
  mul: { base: 0x161e38, glow: 0x2c50c8, border: 0x7c9cff, title: 0xa8beff },
  div: { base: 0x32191b, glow: 0xb03434, border: 0xff8c8c, title: 0xffb0b0 },
  ice: { base: 0x16263a, glow: 0x4f9fd0, border: 0xa5dcff, title: 0xc4e9ff },
  electric: { base: 0x27240f, glow: 0x9c8a1e, border: 0xffe65a, title: 0xfff08c },
  fire: { base: 0x2e160d, glow: 0xd0521a, border: 0xffa04a, title: 0xffc078 },
};

/** particelle che si muovono in linea retta e rientrano dal lato opposto */
class Drift {
  constructor(w, h, n, make) {
    this.hw = w / 2;
    this.hh = h / 2;
    this.items = Array.from({ length: n }, () => ({
      x: rand(-this.hw, this.hw), y: rand(-this.hh, this.hh), phase: rand(0, Math.PI * 2), ...make(),
    }));
  }

  /** margin: mezzo ingombro del disegno; draw(p, x, y, alpha), con alpha che va a 0 vicino ai bordi */
  update(dt, t, margin, draw) {
    const mx = this.hw - margin;
    const my = this.hh - margin;
    for (const p of this.items) {
      p.x += (p.vx || 0) * dt;
      p.y += (p.vy || 0) * dt;
      if (Math.abs(p.x) > mx) { p.x = p.x > 0 ? -mx : mx; p.y = rand(-my, my); }
      if (Math.abs(p.y) > my) { p.y = p.y > 0 ? -my : my; p.x = rand(-mx, mx); }
      const x = Phaser.Math.Clamp(p.x + (p.sway || 0) * Math.sin(t * 1.6 + p.phase), -mx, mx);
      const edge = Math.min(mx - Math.abs(p.x), my - Math.abs(p.y));
      // 0 fuori dalla fascia del testo, 1 dentro, sfumato in 10 px
      const inText = Phaser.Math.Clamp(Math.min(p.y - TEXT_TOP, TEXT_BOTTOM - p.y) / 10 + 1, 0, 1);
      draw(p, Math.round(x), Math.round(p.y), Phaser.Math.Clamp(edge / 12, 0, 1) * (1 - (1 - TEXT_DIM) * inText));
    }
  }
}

function plus(g, x, y, s) {
  g.fillRect(x - s, y - 1, s * 2, 2).fillRect(x - 1, y - s, 2, s - 1).fillRect(x - 1, y + 1, 2, s - 1);
}

function times(g, x, y, s) {
  for (let i = -s; i <= s; i++) {
    g.fillRect(x + i, y + i, 2, 1);
    if (i !== 0) g.fillRect(x + i, y - i, 2, 1);
  }
}

function divide(g, x, y, s) {
  g.fillRect(x - s, y - 1, s * 2, 2).fillRect(x - 1, y - s, 2, 2).fillRect(x - 1, y + s - 2, 2, 2);
}

/** fiocco a pixel: croce + diagonali; i piccoli sono solo una crocetta */
export function flake(g, x, y, s) {
  g.fillRect(x - s, y, s * 2 + 1, 1).fillRect(x, y - s, 1, s).fillRect(x, y + 1, 1, s);
  if (s < 3) return;
  for (let i = 1; i < s; i++) {
    g.fillRect(x + i, y + i, 1, 1).fillRect(x - i, y + i, 1, 1).fillRect(x + i, y - i, 1, 1).fillRect(x - i, y - i, 1, 1);
  }
}

/** segni matematici che salgono (carte × e ÷) */
function symbols(w, h, color, shape) {
  const d = new Drift(w, h, 11, () => ({ vy: rand(-14, -7), sway: 3, s: Phaser.Math.Between(3, 6) }));
  return (g, dt, t) => d.update(dt, t, 8, (p, x, y, a) => {
    g.fillStyle(color, 0.45 * a);
    shape(g, x, y, p.s);
  });
}

// nome del tema -> (larghezza, altezza) -> draw(g, dt, t)
const EFFECTS = {
  mul: (w, h) => symbols(w, h, 0x5a82ff, times),
  div: (w, h) => symbols(w, h, 0xff6e6e, divide),

  // "+" verdi che salgono
  hp(w, h) {
    const d = new Drift(w, h, 13, () => ({ vy: rand(-24, -11), sway: 2, s: Phaser.Math.Between(2, 5) }));
    return (g, dt, t) => d.update(dt, t, 7, (p, x, y, a) => {
      g.fillStyle(0x64e67c, 0.42 * a);
      plus(g, x, y, p.s);
    });
  },

  // scie di vento, e polvere in basso, che corrono all'indietro
  speed(w, h) {
    const wind = new Drift(w, h, 14, () => ({ vx: rand(-130, -60), len: Phaser.Math.Between(10, 24) }));
    const dust = new Drift(w, 26, 14, () => ({ vx: rand(-50, -25), s: Phaser.Math.Between(1, 3) }));
    return (g, dt, t) => {
      wind.update(dt, t, 13, (p, x, y, a) => g.fillStyle(0xffe2b8, 0.3 * a).fillRect(x - Math.floor(p.len / 2), y, p.len, 1));
      dust.update(dt, t, 4, (p, x, y, a) => g.fillStyle(0xd8a870, 0.35 * a).fillCircle(x, h / 2 - 14 + y, p.s));
    };
  },

  // palline blu e rosse con la scia
  bulletSpeed(w, h) {
    const d = new Drift(w, h, 8, () => ({ vx: rand(75, 150), color: Math.random() < 0.5 ? 0x5078ff : 0xff6464 }));
    return (g, dt, t) => d.update(dt, t, 15, (p, x, y, a) => {
      for (let i = 1; i <= 4; i++) g.fillStyle(p.color, 0.3 * a * (1 - i / 5)).fillRect(x - 2 - i * 3, y - 1, 3, 2);
      g.fillStyle(p.color, 0.6 * a).fillCircle(x, y, 3);
    });
  },

  // proiettili con l'anello viola che galleggiano
  ammo(w, h) {
    const d = new Drift(w, h, 9, () => ({ vy: rand(-11, -5), sway: 4, s: Phaser.Math.Between(3, 6) }));
    return (g, dt, t) => d.update(dt, t, 9, (p, x, y, a) => {
      g.fillStyle(0xffffff, 0.14 * a).fillCircle(x, y, p.s);
      g.lineStyle(1, 0xff5aff, 0.5 * a).strokeCircle(x, y, p.s + 1);
    });
  },

  // fiocchi di neve e un po' di neve posata sul fondo
  ice(w, h) {
    const d = new Drift(w, h, 16, () => ({ vy: rand(9, 22), sway: 5, s: Phaser.Math.Between(1, 4) }));
    const snow = Array.from({ length: Math.floor((w - 4) / 4) }, (_, i) => Math.round(3 + 1.5 * Math.sin(i * 0.7) + rand(0, 1)));
    return (g, dt, t) => {
      d.update(dt, t, 6, (p, x, y, a) => {
        g.fillStyle(0xd2f0ff, (p.s < 3 ? 0.35 : 0.5) * a);
        flake(g, x, y, p.s);
      });
      g.fillStyle(0xd2f0ff, 0.3);
      snow.forEach((s, i) => g.fillRect(-w / 2 + 2 + i * 4, h / 2 - 2 - s, 4, s));
    };
  },

  // scosse a zig-zag ogni tanto, con qualche scintilla
  electric(w, h) {
    const FLASH = 0.28;
    const STEPS = 8;
    const bolts = [-1, 1].map((side, i) => ({ side, wait: 0.2 + i * 0.5, ttl: 0, pts: [] }));
    const sparks = new Drift(w, h, 9, () => ({ vy: rand(-16, -6), vx: rand(-8, 8) }));
    const strike = (b) => {
      const x0 = b.side * rand(w * 0.2, w * 0.4);   // ai lati: al centro c'e' il testo
      b.pts = Array.from({ length: STEPS + 1 }, (_, i) => ({
        x: Phaser.Math.Clamp(Math.round(x0 + (i % 2 ? 1 : -1) * rand(2, 10)), -w / 2 + 4, w / 2 - 4),
        y: Math.round(-h / 2 + 3 + ((h - 6) * i) / STEPS),
      }));
      b.ttl = FLASH;
      b.wait = rand(0.5, 1.4);
    };
    return (g, dt, t) => {
      sparks.update(dt, t, 4, (p, x, y, a) => {
        if (Math.sin(t * 9 + p.phase) > 0) g.fillStyle(0xfff5b4, 0.5 * a).fillRect(x, y, 2, 2);
      });
      for (const b of bolts) {
        if (b.ttl <= 0) {
          b.wait -= dt;
          if (b.wait <= 0) strike(b);
          continue;
        }
        b.ttl -= dt;
        const a = Math.max(0, b.ttl / FLASH);
        g.lineStyle(3, 0xffe65a, 0.25 * a).strokePoints(b.pts);
        g.lineStyle(1, 0xfffbe0, 0.8 * a).strokePoints(b.pts);
      }
    };
  },

  // lingue di fuoco sul fondo e braci che salgono
  fire(w, h) {
    const embers = new Drift(w, h, 14, () => ({
      vy: rand(-34, -15), sway: 4, s: Phaser.Math.Between(1, 2), color: Phaser.Utils.Array.GetRandom([0xff8c28, 0xffc83c, 0xff5a1e]),
    }));
    const cols = Math.floor((w - 4) / 4);
    return (g, dt, t) => {
      for (const [color, tall] of [[0xff5a1e, 17], [0xffa028, 10], [0xffdc64, 5]]) {
        g.fillStyle(color, 0.3);
        for (let i = 0; i < cols; i++) {
          const k = 0.62 + 0.24 * Math.sin(t * 5 + i * 0.9) + 0.14 * Math.sin(t * 8.3 - i * 1.7);
          const fh = Math.max(1, Math.round(tall * k));
          g.fillRect(-w / 2 + 2 + i * 4, h / 2 - 2 - fh, 4, fh);
        }
      }
      embers.update(dt, t, 5, (p, x, y, a) => g.fillStyle(p.color, 0.6 * a).fillRect(x, y, p.s, p.s));
    };
  },
};

/** fondo fisso della carta: colore pieno e alone a fasce che si accende verso il basso */
export function drawCardBase(g, theme, w, h) {
  const bands = 10;
  const bh = h / 2 / bands;
  g.fillStyle(theme.base, 1).fillRect(-w / 2, -h / 2, w, h);
  for (let i = 0; i < bands; i++) {
    g.fillStyle(theme.glow, 0.4 * ((i + 1) / bands) ** 2).fillRect(-w / 2, i * bh, w, bh);
  }
}

/** ritorna update(dt, t): ridisegna l'animazione del tema nel Graphics g */
export function cardEffect(g, name, w, h) {
  const draw = EFFECTS[name](w, h);
  return (dt, t) => {
    g.clear();
    draw(g, dt, t);
  };
}
