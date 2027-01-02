'use strict';

// Builds "Sheaf", the typeface of the project website: two weights drawn from the
// same skeletons. Its signature is the folded page corner on stems and dots.
// Run `node docs/font/build.js` after changing a glyph. No dependencies.

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const WEIGHTS = [
    { style: 'Regular', weight: 400, V: 82, H: 74 },   // V: vertical stems, H: horizontal strokes
    { style: 'Bold', weight: 700, V: 134, H: 114 }
];
const XH = 520, CAP = 710, ASC = 750, DESC = -220, OV = 10;
const ROUND = 0.8; // roundness of curves: 0.55 draws a circle, 1 a square

// --- GEOMETRY ---
// Outlines are TrueType quadratics. Filled outlines run clockwise and holes the other
// way, so overlapping shapes simply merge.

const point = (x, y, on = true) => ({ x, y, on });

function area(points) {
    return points.reduce((sum, a, i) => {
        const b = points[(i + 1) % points.length];
        return sum + a.x * b.y - b.x * a.y;
    }, 0) / 2;
}

function polygon(coords) {
    const points = coords.map(([x, y]) => point(x, y));
    return area(points) > 0 ? points.reverse() : points;
}

/** Centre line of a stroke: straight lines and curves. */
class Path {
    constructor(x, y) { this.at = [x, y]; this.parts = []; }
    add(c1, c2, end) { this.parts.push([this.at, c1, c2, end]); this.at = end; return this; }
    line(x, y) { return this.add(null, null, [x, y]); }
    /** Quarter curve that leaves sideways and arrives vertical. */
    h(x, y) { const [px, py] = this.at; return this.add([px + ROUND * (x - px), py], [x, y - ROUND * (y - py)], [x, y]); }
    /** Quarter curve that leaves vertical and arrives sideways. */
    v(x, y) { const [px, py] = this.at; return this.add([px, py + ROUND * (y - py)], [x - ROUND * (x - px), y], [x, y]); }
    curve(x1, y1, x2, y2, x, y) { return this.add([x1, y1], [x2, y2], [x, y]); }
}
const from = (x, y) => new Path(x, y);

const bezier = (a, b, c, d, t) => (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d;
const slope = (a, b, c, d, t) => 3 * (1 - t) ** 2 * (b - a) + 6 * (1 - t) * t * (c - b) + 3 * t * t * (d - c);

/** Where the tangents of two samples cross: the control point of the curve between them. */
function control(a, b) {
    const det = b.tx * a.ty - a.tx * b.ty;
    if (Math.abs(det) < 0.02) return null;
    const dx = b.x - a.x, dy = b.y - a.y;
    const s = (b.tx * dy - b.ty * dx) / det;
    const u = (a.tx * dy - a.ty * dx) / det;
    return s > 0 && u < 0 ? point(a.x + s * a.tx, a.y + s * a.ty, false) : null;
}

/** One side of a stroke: sign +1 is left of the direction of travel, -1 is right. */
function side(parts, V, H, sign) {
    const out = [];
    const push = p => {
        const last = out[out.length - 1];
        if (!last || Math.hypot(last.x - p.x, last.y - p.y) > 1) out.push(p);
    };
    const offset = (x, y, dx, dy) => {
        const length = Math.hypot(dx, dy);
        return [x - sign * dy / length * V / 2, y + sign * dx / length * H / 2];
    };

    for (const [p0, c1, c2, p1] of parts) {
        if (!c1) {
            const dx = p1[0] - p0[0], dy = p1[1] - p0[1];
            push(point(...offset(p0[0], p0[1], dx, dy)));
            push(point(...offset(p1[0], p1[1], dx, dy)));
            continue;
        }
        const along = t => offset(
            bezier(p0[0], c1[0], c2[0], p1[0], t), bezier(p0[1], c1[1], c2[1], p1[1], t),
            slope(p0[0], c1[0], c2[0], p1[0], t), slope(p0[1], c1[1], c2[1], p1[1], t));
        const sample = t => {
            const [x, y] = along(t);
            const [ax, ay] = along(Math.max(0, t - 1e-4));
            const [bx, by] = along(Math.min(1, t + 1e-4));
            const length = Math.hypot(bx - ax, by - ay) || 1;
            return { x, y, tx: (bx - ax) / length, ty: (by - ay) / length };
        };
        let previous = sample(0);
        push(point(previous.x, previous.y));
        for (let i = 1; i <= 6; i++) {
            const next = sample(i / 6);
            const handle = control(previous, next);
            if (handle) out.push(handle);
            push(point(next.x, next.y));
            previous = next;
        }
    }
    return out;
}

function stroke(centre, V, H, closed) {
    const left = side(centre.parts, V, H, 1);
    const right = side(centre.parts, V, H, -1);
    if (!closed) return [left.concat(right.reverse())];
    for (const outline of [left, right]) {
        const first = outline[0], last = outline[outline.length - 1];
        if (Math.hypot(first.x - last.x, first.y - last.y) <= 1) outline.pop();
    }
    return [left, right.reverse()];
}

/** A line through several points with sharp (mitred) joints. */
function polyline(coords, width) {
    const normal = (a, b) => {
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        return [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
    };
    const edge = sign => coords.map((p, i) => {
        const before = i > 0 ? normal(coords[i - 1], p) : null;
        const after = i < coords.length - 1 ? normal(p, coords[i + 1]) : null;
        const a = before || after, b = after || before;
        const k = sign * width / 2 / (1 + a[0] * b[0] + a[1] * b[1]);
        return [p[0] + k * (a[0] + b[0]), p[1] + k * (a[1] + b[1])];
    });
    return polygon(edge(1).concat(edge(-1).reverse()));
}

/** Where the lines p-q and a-b cross. */
function meet(p, q, a, b) {
    const dx = q[0] - p[0], dy = q[1] - p[1], ex = b[0] - a[0], ey = b[1] - a[1];
    const t = ((a[0] - p[0]) * ey - (a[1] - p[1]) * ex) / (dx * ey - dy * ex);
    return [p[0] + t * dx, p[1] + t * dy];
}

/** Half the length of the flat end of a slanted stroke. */
const flatEnd = (x0, y0, x1, y1, v) => v * Math.hypot(x1 - x0, y1 - y0) / Math.abs(y1 - y0) / 2;

const superellipse = (cx, cy, rx, ry) =>
    from(cx + rx, cy).v(cx, cy + ry).h(cx - rx, cy).v(cx, cy - ry).h(cx + rx, cy);

// --- GLYPHS ---

function design({ V, H }) {
    const glyphs = new Map();
    const wide = n => Math.round(n + (V - 82) * 0.65);
    const R = Math.round(38 - (V - 82) / 9);   // side bearing next to a round side
    const F = Math.round(62 - (V - 82) / 8);   // side bearing next to a straight side
    const FOLD = V * 0.52;
    const DOT = V * 1.14;

    function glyph(char, w, lsb, rsb, draw) {
        const outlines = [];
        const g = {
            w,
            stroke(centre, { closed = false, v = V, h = H } = {}) { outlines.push(...stroke(centre, v, h, closed)); },
            /** A closed bowl, given by its outer box. */
            ring(x0, y0, x1, y1, { v = V, h = H } = {}) {
                g.stroke(superellipse((x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0 - v) / 2, (y1 - y0 - h) / 2), { closed: true, v, h });
            },
            stem(x, y0, y1, fold, v = V) {
                const f = FOLD * v / V;
                if (fold === 'l') g.poly([[x, y0], [x, y1 - f], [x + f, y1], [x + v, y1], [x + v, y0]]);
                else if (fold === 'r') g.poly([[x, y0], [x, y1], [x + v - f, y1], [x + v, y1 - f], [x + v, y0]]);
                else g.poly([[x, y0], [x, y1], [x + v, y1], [x + v, y0]]);
            },
            /** anchor: whether y is the top, middle or bottom of the bar. */
            bar(x0, x1, y, anchor = 'm', fold, h = H) {
                const y0 = anchor === 't' ? y - h : anchor === 'b' ? y : y - h / 2;
                const f = fold ? FOLD * 0.9 : 0;
                g.poly([[x0, y0], [x0, y0 + h - f], [x0 + f, y0 + h], [x1, y0 + h], [x1, y0]]);
            },
            /** A slanted stroke cut flat at both ends; x marks the middle of each end. */
            diag(xb, yb, xt, yt, v = V) {
                const half = flatEnd(xb, yb, xt, yt, v);
                g.poly([[xb - half, yb], [xt - half, yt], [xt + half, yt], [xb + half, yb]]);
            },
            /** The same, given by its bottom left and top right corners. */
            span(x0, y0, x1, y1, v = V) {
                let half = v / 2;
                for (let i = 0; i < 9; i++) half = flatEnd(x0 + half, y0, x1 - half, y1, v);
                g.diag(x0 + half, y0, x1 - half, y1, v);
            },
            /** A slanted stroke that leaves another one along the line a-b, towards "start", and ends flat at "end". */
            branch(end, start, a, b, v = V) {
                const half = flatEnd(...start, ...end, v);
                const edge = side => meet([end[0] + side, end[1]], [start[0] + side, start[1]], a, b);
                g.poly([[end[0] - half, end[1]], edge(-half), edge(half), [end[0] + half, end[1]]]);
            },
            line(coords, v = V) { outlines.push(polyline(coords, v)); },
            poly(coords) { outlines.push(polygon(coords)); },
            /** A tiny page: the dot of the typeface. */
            dot(cx, cy, size = DOT) {
                const s = size / 2, f = size * 0.38;
                g.poly([[cx - s, cy - s], [cx - s, cy + s], [cx + s - f, cy + s], [cx + s, cy + s - f], [cx + s, cy - s]]);
            },
            disc(cx, cy, r) {
                const outline = side(superellipse(cx, cy, r, r).parts, 0, 0, 1);
                outline.pop();
                outlines.push(area(outline) > 0 ? outline.reverse() : outline);
            }
        };
        draw(g);
        glyphs.set(char, {
            width: Math.round(lsb + w + rsb),
            outlines: outlines.map(outline => outline.map(p => point(Math.round(p.x + lsb), Math.round(p.y), p.on)))
        });
    }

    /** A new glyph from another one, mirrored or turned upside down. */
    function derive(char, source, how) {
        const { width, outlines } = glyphs.get(source);
        glyphs.set(char, {
            width,
            outlines: outlines.map(outline => how === 'mirror'
                ? outline.map(p => point(width - p.x, p.y, p.on)).reverse()
                : outline.map(p => point(width - p.x, XH - p.y, p.on)))
        });
    }

    const T = XH + OV - H / 2;     // centre line of the top of round lower case
    const B = -OV + H / 2;         // centre line of the bottom of round shapes
    const CT = CAP + OV - H / 2;   // centre line of the top of round capitals
    const l = V / 2;               // centre line of a left side
    // Height of a curved ending. It grows with the weight, or its inner edge would fold over itself.
    const tip = n => n * Math.sqrt(V / 82);

    // Lower case
    const shoulder = (g, x0, x1, top = T) => g.stroke(from(x0, XH * 0.6).v(x0 + (x1 - x0) * 0.52, top).h(x1, XH * 0.58).line(x1, 0));
    let w = wide(440);
    glyph('a', w, R, F, g => {
        const r = g.w - l, bowl = XH * 0.54;
        g.stroke(from(l + 14, T - tip(72)).v(g.w * 0.52, T).h(r, T - 172).line(r, XH * 0.4));
        g.stem(g.w - V, 0, XH * 0.56);
        g.stroke(from(r, bowl).line(g.w * 0.48, bowl).h(l, (bowl + B) / 2).v(g.w * 0.45, B).h(r, B + (bowl - B) * 0.62));
    });
    w = wide(478);
    glyph('b', w, F, R, g => { g.stem(0, 0, ASC, 'l'); g.ring(0, -OV, g.w, XH + OV); });
    glyph('d', w, R, F, g => { g.stem(g.w - V, 0, ASC, 'r'); g.ring(0, -OV, g.w, XH + OV); });
    glyph('p', w, F, R, g => { g.stem(0, DESC, XH, 'l'); g.ring(0, -OV, g.w, XH + OV); });
    glyph('q', w, R, F, g => { g.stem(g.w - V, DESC, XH, 'r'); g.ring(0, -OV, g.w, XH + OV); });
    glyph('o', wide(486), R, R, g => g.ring(0, -OV, g.w, XH + OV));
    glyph('c', wide(434), R, R - 12, g => {
        const r = g.w - l + 6;
        g.stroke(from(r, T - tip(84)).v(g.w * 0.53, T).h(l, XH / 2).v(g.w * 0.53, B).h(r, B + tip(84)));
    });
    glyph('e', wide(462), R, R - 6, g => {
        const r = g.w - l, middle = XH / 2 + 8;
        g.stroke(from(r, middle).v(g.w * 0.52, T).h(l, XH / 2).v(g.w * 0.53, B).h(r + 4, B + tip(80)));
        g.bar(l, r + l, middle);
    });
    glyph('f', wide(300), 26, 8, g => {
        const x = 58 + l;
        g.stroke(from(x, 0).line(x, ASC - tip(130)).v(x + tip(130), ASC - H / 2).line(g.w - 8, ASC - H / 2));
        g.bar(0, g.w - 24, XH, 't');
    });
    glyph('g', w, R, F, g => {
        const r = g.w - l, low = DESC + H / 2;
        g.ring(0, -OV, g.w, XH + OV);
        g.stem(g.w - V, XH * 0.3, XH, 'r');
        g.stroke(from(r, XH * 0.4).line(r, low + 130).v(g.w * 0.5, low).h(l + 30, low + tip(70)));
    });
    w = wide(440);
    glyph('h', w, F, F - 4, g => { g.stem(0, 0, ASC, 'l'); shoulder(g, l, g.w - l); });
    glyph('n', w, F, F - 4, g => { g.stem(0, 0, XH, 'l'); shoulder(g, l, g.w - l); });
    glyph('m', wide(712), F, F - 4, g => {
        g.stem(0, 0, XH, 'l');
        shoulder(g, l, g.w / 2);
        shoulder(g, g.w / 2, g.w - l);
    });
    glyph('u', w, F - 4, F, g => {
        g.stem(0, XH * 0.34, XH, 'l');
        g.stroke(from(l, XH * 0.46).line(l, XH * 0.4).v(g.w * 0.48, B).h(g.w - l, XH * 0.42));
        g.stem(g.w - V, 0, XH, 'r');
    });
    glyph('r', wide(286), F, 14, g => {
        g.stem(0, 0, XH, 'l');
        g.stroke(from(l, XH * 0.56).v(g.w * 0.76, T).line(g.w, T));
    });
    glyph('i', V, F, F, g => { g.stem(0, 0, XH, 'l'); g.dot(l, XH + 76 + DOT / 2); });
    glyph('ı', V, F, F, g => g.stem(0, 0, XH, 'l'));
    glyph('j', V, F - 24, F, g => {
        const low = DESC + H / 2;
        g.stem(0, XH * 0.5, XH, 'l');
        g.stroke(from(l, XH * 0.6).line(l, low + 100).v(l - 112, low));
        g.dot(l, XH + 76 + DOT / 2);
    });
    glyph('l', V + 62, F, 20, g => {
        g.stroke(from(l, XH).line(l, H / 2 + 110).v(l + 96, H / 2));
        g.stem(0, XH * 0.8, ASC, 'l');
    });
    const arms = (g, foot, top, knee, leg, v) => {
        g.branch(top, foot, [l, 0], [l, CAP], v); // out of the stem
        g.branch(leg, knee, foot, top, v);        // out of the arm
    };
    glyph('k', wide(432), F, 22, g => {
        g.stem(0, 0, ASC, 'l');
        arms(g, [V * 0.55, XH * 0.27], [g.w - V * 0.62, XH], [V + (g.w - V) * 0.2, XH * 0.52], [g.w - V * 0.55, 0], V * 0.93);
    });
    glyph('s', wide(398), R - 4, R - 4, g => {
        const r = g.w - l, middle = XH / 2, bend = (T - middle) * 0.52, c = g.w / 2;
        g.stroke(from(r - 8, T - tip(74)).v(c, T).h(l + 8, T - bend).v(c, middle).h(r, middle - bend).v(c, B).h(l, B + tip(74)));
    });
    glyph('t', wide(304), 26, 18, g => {
        const x = 40 + l;
        g.stroke(from(x, XH + 20).line(x, H / 2 + 120).v(x + 112, H / 2).line(g.w - 10, H / 2));
        g.stem(40, XH - 20, XH + 142, 'l');
        g.bar(0, g.w - 20, XH, 't');
    });
    glyph('v', wide(446), 14, 14, g => {
        g.diag(g.w / 2 - V * 0.16, 0, V * 0.56, XH);
        g.diag(g.w / 2 + V * 0.16, 0, g.w - V * 0.56, XH);
    });
    glyph('w', wide(678), 14, 14, g => {
        const v = V * 0.9;
        g.diag(g.w * 0.28, 0, v * 0.54, XH, v);
        g.diag(g.w * 0.28, 0, g.w / 2, XH * 0.86, v);
        g.diag(g.w * 0.72, 0, g.w / 2, XH * 0.86, v);
        g.diag(g.w * 0.72, 0, g.w - v * 0.54, XH, v);
    });
    glyph('x', wide(432), 16, 16, g => {
        g.diag(V * 0.56, 0, g.w - V * 0.56, XH);
        g.diag(g.w - V * 0.56, 0, V * 0.56, XH);
    });
    glyph('y', wide(446), 14, 14, g => {
        const foot = g.w / 2 + V * 0.02, top = g.w - V * 0.56;
        g.diag(foot, 0, V * 0.56, XH); // ends exactly where it meets the tail
        g.diag(foot + (top - foot) * DESC / XH, DESC, top, XH);
    });
    glyph('z', wide(400), R - 6, R - 6, g => {
        g.bar(0, g.w, XH, 't', true);
        g.bar(0, g.w, 0, 'b');
        g.span(0, H, g.w, XH - H);
    });

    // Capitals
    const bowl = (g, top, bottom, right, turn) => g.stroke(
        from(V * 0.85, top).line(turn, top).h(right, (top + bottom) / 2).v(turn, bottom).line(V * 0.85, bottom));
    glyph('A', wide(622), 14, 14, g => {
        const apex = V * 0.2, foot = V * 0.56, cross = CAP * 0.26;
        const at = y => foot + (g.w / 2 - apex - foot) * y / CAP;
        g.diag(foot, 0, g.w / 2 - apex, CAP);
        g.diag(g.w - foot, 0, g.w / 2 + apex, CAP);
        g.bar(at(cross), g.w - at(cross), cross);
    });
    glyph('B', wide(498), F, R, g => {
        const middle = CAP * 0.52;
        g.stem(0, 0, CAP, 'l');
        bowl(g, CAP - H / 2, middle, g.w - l - 18, g.w * 0.5);
        bowl(g, middle, H / 2, g.w - l, g.w * 0.52);
    });
    const round = (g, fromY, toY) => from(g.w - l, fromY).v(g.w * 0.53, CT).h(l, CAP / 2).v(g.w * 0.53, B).h(g.w - l, toY);
    glyph('C', wide(566), R, R - 8, g => g.stroke(round(g, CT - tip(108), B + tip(108))));
    glyph('D', wide(578), F, R, g => {
        g.stem(0, 0, CAP, 'l');
        bowl(g, CAP - H / 2, H / 2, g.w - l, g.w * 0.42);
    });
    glyph('E', wide(432), F, 34, g => {
        g.stem(0, 0, CAP, 'l');
        g.bar(V * 0.7, g.w, CAP, 't');
        g.bar(V * 0.7, g.w - 30, CAP / 2 + 6);
        g.bar(V * 0.7, g.w, 0, 'b');
    });
    glyph('F', wide(416), F, 24, g => {
        g.stem(0, 0, CAP, 'l');
        g.bar(V * 0.7, g.w, CAP, 't');
        g.bar(V * 0.7, g.w - 24, CAP * 0.46);
    });
    glyph('G', wide(598), R, F - 10, g => {
        g.stroke(round(g, CT - tip(108), CAP * 0.44));
        g.bar(g.w * 0.52, g.w, CAP * 0.47, 't');
    });
    glyph('H', wide(552), F, F, g => {
        g.stem(0, 0, CAP, 'l');
        g.stem(g.w - V, 0, CAP, 'r');
        g.bar(l, g.w - l, CAP * 0.5);
    });
    glyph('I', V, F + 8, F + 8, g => g.stem(0, 0, CAP, 'l'));
    glyph('J', wide(390), 24, F, g => {
        g.stem(g.w - V, CAP * 0.5, CAP, 'r');
        g.stroke(from(g.w - l, CAP * 0.6).line(g.w - l, B + 190).v(g.w * 0.5, B).h(l, B + 150));
    });
    glyph('K', wide(522), F, 18, g => {
        g.stem(0, 0, CAP, 'l');
        arms(g, [V * 0.6, CAP * 0.28], [g.w - V * 0.66, CAP], [V + (g.w - V) * 0.22, CAP * 0.53], [g.w - V * 0.56, 0], V);
    });
    glyph('L', wide(414), F, 22, g => { g.stem(0, 0, CAP, 'l'); g.bar(l, g.w, 0, 'b'); });
    glyph('M', wide(684), F, F, g => {
        g.stem(0, 0, CAP, 'l');
        g.stem(g.w - V, 0, CAP, 'r');
        g.diag(g.w / 2 - V * 0.12, CAP * 0.2, V * 1.02, CAP, V * 0.92);
        g.diag(g.w / 2 + V * 0.12, CAP * 0.2, g.w - V * 1.02, CAP, V * 0.92);
    });
    glyph('N', wide(566), F, F, g => {
        g.stem(0, 0, CAP, 'l');
        g.stem(g.w - V, 0, CAP, 'r');
        g.diag(g.w - V * 0.92, 0, V * 1.1, CAP);
    });
    glyph('O', wide(646), R, R, g => g.ring(0, -OV, g.w, CAP + OV));
    glyph('Q', wide(646), R, R, g => {
        g.ring(0, -OV, g.w, CAP + OV);
        g.line([[g.w * 0.57, CAP * 0.25], [g.w - V * 0.12, -56]]);
    });
    glyph('P', wide(486), F, R - 6, g => {
        g.stem(0, 0, CAP, 'l');
        bowl(g, CAP - H / 2, CAP * 0.43, g.w - l, g.w * 0.52);
    });
    glyph('R', wide(508), F, 22, g => {
        const middle = CAP * 0.45;
        g.stem(0, 0, CAP, 'l');
        bowl(g, CAP - H / 2, middle, g.w - l - 10, g.w * 0.52);
        g.diag(g.w - V * 0.54, 0, g.w * 0.48, middle + H * 0.2);
    });
    glyph('S', wide(504), R - 2, R - 2, g => {
        const r = g.w - l, middle = CAP / 2 + 6, bend = (CT - middle) * 0.53, c = g.w / 2;
        g.stroke(from(r - 10, CT - tip(96)).v(c, CT).h(l + 12, CT - bend).v(c, middle).h(r, middle - bend).v(c, B).h(l, B + tip(96)));
    });
    glyph('T', wide(506), 20, 20, g => { g.bar(0, g.w, CAP, 't', true); g.stem((g.w - V) / 2, 0, CAP - H / 2); });
    glyph('U', wide(556), F - 4, F - 4, g => {
        g.stem(0, CAP * 0.5, CAP, 'l');
        g.stem(g.w - V, CAP * 0.5, CAP, 'r');
        g.stroke(from(l, CAP * 0.62).line(l, CAP * 0.36).v(g.w * 0.5, B).h(g.w - l, CAP * 0.36).line(g.w - l, CAP * 0.62));
    });
    glyph('V', wide(604), 12, 12, g => {
        g.diag(g.w / 2 - V * 0.18, 0, V * 0.56, CAP);
        g.diag(g.w / 2 + V * 0.18, 0, g.w - V * 0.56, CAP);
    });
    glyph('W', wide(872), 14, 14, g => {
        const v = V * 0.94;
        g.diag(g.w * 0.28, 0, v * 0.54, CAP, v);
        g.diag(g.w * 0.28, 0, g.w / 2, CAP * 0.82, v);
        g.diag(g.w * 0.72, 0, g.w / 2, CAP * 0.82, v);
        g.diag(g.w * 0.72, 0, g.w - v * 0.54, CAP, v);
    });
    glyph('X', wide(560), 16, 16, g => {
        g.diag(V * 0.58, 0, g.w - V * 0.62, CAP);
        g.diag(g.w - V * 0.58, 0, V * 0.62, CAP);
    });
    glyph('Y', wide(564), 12, 12, g => {
        const c = g.w / 2;
        g.stem(c - l, 0, CAP * 0.48);
        for (const side of [-1, 1]) g.branch([c + side * (c - V * 0.58), CAP], [c + side * V * 0.08, CAP * 0.42], [c, 0], [c, CAP]);
    });
    glyph('Z', wide(496), R - 2, R - 2, g => {
        g.bar(0, g.w, CAP, 't', true);
        g.bar(0, g.w, 0, 'b');
        g.span(0, H, g.w, CAP - H);
    });

    // Figures, all the same advance
    const figure = wide(578);
    const digit = (char, width, draw) => glyph(char, width, (figure - width) / 2, (figure - width) / 2, draw);
    digit('0', wide(500), g => g.ring(0, -OV, g.w, CAP + OV));
    digit('1', wide(400), g => {
        // The flag rises to the corner of the stem and ends inside it.
        const x = g.w * 0.62 - l, end = -16, inside = x + V * 0.3, slant = 0.68;
        const length = Math.hypot(1, slant), top = CAP - (x - end) * slant;
        g.stem(x, 0, CAP, 'r');
        g.poly([[end, top], [x, CAP], [inside, CAP], [inside, CAP + (inside - x) * slant - H * length], [end + H * slant / length, top - H / length]]);
        g.bar(g.w * 0.16, g.w, 0, 'b');
    });
    digit('2', wide(478), g => {
        g.stroke(from(l + 4, CT - 112).v(g.w * 0.52, CT).h(g.w - l - 6, CT - 158)
            .curve(g.w - l - 6, CT - 300, V * 0.9, H / 2 + 165, V * 0.55, H / 2));
        g.bar(0, g.w, 0, 'b');
    });
    digit('3', wide(478), g => {
        const middle = CAP * 0.52;
        g.stroke(from(l + 10, CT - tip(92)).v(g.w * 0.5, CT).h(g.w - l - 18, (CT + middle) / 2).v(g.w * 0.46, middle));
        g.stroke(from(g.w * 0.46, middle).h(g.w - l, (middle + B) / 2).v(g.w * 0.49, B).h(l, B + tip(92)));
        g.bar(g.w * 0.28, g.w * 0.48, middle);
    });
    digit('4', wide(522), g => {
        const x = g.w * 0.86 - V, y = CAP * 0.27;
        g.span(0, y + H / 2, x + V - FOLD, CAP, V * 0.9);
        g.bar(0, g.w, y);
        g.stem(x, 0, CAP, 'r');
    });
    digit('5', wide(478), g => {
        const middle = CAP * 0.57;
        g.bar(V * 0.7, g.w - 20, CAP, 't');
        g.stem(V * 0.16, middle - H / 2, CAP, 'l');
        g.stroke(from(V * 0.8, middle).line(g.w * 0.5, middle).h(g.w - l, (middle + B) / 2).v(g.w * 0.48, B).h(l, B + tip(90)));
    });
    digit('6', wide(500), g => {
        g.ring(0, -OV, g.w, CAP * 0.63);
        g.stroke(from(g.w - l - 16, CT - tip(74)).v(g.w * 0.53, CT).h(l, CAP * 0.45).line(l, CAP * 0.3));
    });
    digit('7', wide(462), g => {
        g.bar(0, g.w * 0.9, CAP, 't', true);
        g.span(g.w * 0.2, 0, g.w, CAP);
    });
    digit('8', wide(500), g => {
        g.ring(g.w * 0.05, CAP * 0.47, g.w * 0.95, CAP + OV);
        g.ring(0, -OV, g.w, CAP * 0.47 + H);
    });
    digit('9', wide(500), g => {
        g.ring(0, CAP * 0.37, g.w, CAP + OV);
        g.stroke(from(l + 16, B + tip(74)).v(g.w * 0.47, B).h(g.w - l, CAP * 0.55).line(g.w - l, CAP * 0.7));
    });

    // Punctuation and symbols
    glyph(' ', 236, 0, 0, () => {});
    glyph('\u00a0', 236, 0, 0, () => {}); // non-breaking space
    glyph('.', DOT, F, F, g => g.dot(DOT / 2, DOT / 2));
    const comma = (g, x, y) => {
        g.dot(x + DOT / 2, y + DOT / 2);
        g.poly([[x + DOT * 0.34, y], [x + DOT, y], [x + DOT * 0.46, y - DOT * 1.08], [x, y - DOT * 1.08]]);
    };
    glyph(',', DOT, F - 10, F - 10, g => comma(g, 0, 0));
    glyph(':', DOT, F, F, g => { g.dot(DOT / 2, DOT / 2); g.dot(DOT / 2, XH - DOT / 2 - 20); });
    glyph(';', DOT, F - 10, F - 10, g => { comma(g, 0, 0); g.dot(DOT / 2, XH - DOT / 2 - 20); });
    glyph('…', DOT * 3 + 260, F - 10, F - 10, g => { for (let i = 0; i < 3; i++) g.dot(DOT / 2 + i * (DOT + 130), DOT / 2); });
    glyph('!', V, F + 14, F + 14, g => { g.stem(0, CAP * 0.29, CAP, 'l'); g.dot(l, DOT / 2); });
    derive('¡', '!', 'turn');
    glyph('?', wide(420), 32, 36, g => {
        const x = g.w * 0.52 - 62;
        g.stroke(from(l + 4, CT - tip(96)).v(g.w * 0.52, CT).h(g.w - l, CT - 160).v(g.w * 0.52, CAP * 0.47).h(x, CAP * 0.36).line(x, CAP * 0.28));
        g.dot(x, DOT / 2);
    });
    derive('¿', '?', 'turn');
    const tick = V * 0.9;
    glyph("'", tick, F - 8, F - 8, g => g.stem(0, CAP - 240, CAP, 'l', tick));
    glyph('"', tick * 2 + 76, F - 8, F - 8, g => {
        g.stem(0, CAP - 240, CAP, 'l', tick);
        g.stem(tick + 76, CAP - 240, CAP, 'l', tick);
    });
    const raised = CAP - DOT;
    glyph('’', DOT, 40, 40, g => comma(g, 0, raised));
    glyph('‘', DOT, 40, 40, g => {
        g.dot(DOT / 2, CAP - DOT * 1.6);
        g.poly([[0, CAP - DOT * 1.1], [DOT * 0.66, CAP - DOT * 1.1], [DOT, CAP], [DOT * 0.54, CAP]]);
    });
    glyph('”', DOT * 2 + 56, 40, 40, g => { comma(g, 0, raised); comma(g, DOT + 56, raised); });
    glyph('“', DOT * 2 + 56, 40, 40, g => {
        for (const x of [0, DOT + 56]) {
            g.dot(x + DOT / 2, CAP - DOT * 1.6);
            g.poly([[x, CAP - DOT * 1.1], [x + DOT * 0.66, CAP - DOT * 1.1], [x + DOT, CAP], [x + DOT * 0.54, CAP]]);
        }
    });
    glyph('-', wide(250), 44, 44, g => g.bar(0, g.w, XH * 0.5));
    glyph('–', 440, 40, 40, g => g.bar(0, g.w, XH * 0.5));
    glyph('—', 860, 40, 40, g => g.bar(0, g.w, XH * 0.5));
    glyph('_', 460, 10, 10, g => g.bar(0, g.w, -150, 'b'));
    glyph('+', wide(470), 44, 44, g => {
        g.bar(0, g.w, CAP * 0.42);
        g.stem((g.w - V) / 2, CAP * 0.42 - g.w / 2, CAP * 0.42 + g.w / 2);
    });
    glyph('=', wide(460), 46, 46, g => { g.bar(0, g.w, CAP * 0.53); g.bar(0, g.w, CAP * 0.29); });
    glyph('<', wide(420), 40, 50, g => g.line([[g.w, CAP * 0.67], [V * 0.6, CAP * 0.4], [g.w, CAP * 0.13]], V * 0.9));
    derive('>', '<', 'mirror');
    glyph('^', wide(440), 36, 36, g => g.line([[V * 0.4, CAP - 210], [g.w / 2, CAP - 10], [g.w - V * 0.4, CAP - 210]], V * 0.9));
    glyph('~', wide(480), 40, 40, g => {
        const s = V * 0.45;
        g.stroke(from(s, CAP * 0.34).curve(g.w * 0.2, CAP * 0.58, g.w * 0.38, CAP * 0.54, g.w * 0.5, CAP * 0.43)
            .curve(g.w * 0.62, CAP * 0.32, g.w * 0.8, CAP * 0.28, g.w - s, CAP * 0.52), { v: V * 0.9, h: H * 0.9 });
    });
    glyph('`', wide(230), 30, 30, g => g.diag(g.w * 0.74, CAP - 130, g.w * 0.26, CAP + 30, V * 0.88));
    glyph('/', wide(380), 10, 10, g => g.diag(V * 0.56, -90, g.w - V * 0.56, CAP + 40, V * 0.92));
    derive('\\', '/', 'mirror');
    glyph('|', V * 0.86, 90, 90, g => g.stem(0, -200, 790, null, V * 0.86));
    glyph('(', wide(218), 46, 26, g => g.stroke(
        from(g.w - V * 0.42, 780).curve(V * 0.3, 560, V * 0.3, 60, g.w - V * 0.42, -160), { v: V * 0.94 }));
    derive(')', '(', 'mirror');
    glyph('[', wide(228), 70, 30, g => {
        g.stem(0, -150, 780);
        g.bar(l, g.w, 780, 't');
        g.bar(l, g.w, -150, 'b');
    });
    derive(']', '[', 'mirror');
    glyph('{', wide(286), 30, 30, g => {
        const x = g.w * 0.45, y = 310, top = 780 - H / 2, low = -150 + H / 2;
        g.stroke(from(g.w, top).h(x, top - 100).line(x, y + 90).v(10, y));
        g.stroke(from(10, y).h(x, y - 90).line(x, low + 100).v(g.w, low));
    });
    derive('}', '{', 'mirror');
    glyph('*', wide(350), 34, 34, g => {
        const x = g.w / 2, y = CAP - 180, s = V * 0.72, arm = 156;
        for (const angle of [90, 30, -30]) {
            const dx = Math.cos(angle * Math.PI / 180) * arm, dy = Math.sin(angle * Math.PI / 180) * arm;
            g.line([[x - dx, y - dy], [x + dx, y + dy]], s);
        }
    });
    glyph('#', wide(570), 32, 32, g => {
        const s = V * 0.86;
        g.diag(g.w * 0.23, 0, g.w * 0.39, CAP, s);
        g.diag(g.w * 0.61, 0, g.w * 0.77, CAP, s);
        g.bar(g.w * 0.05, g.w, CAP * 0.65, 'm', false, H * 0.88);
        g.bar(0, g.w * 0.95, CAP * 0.34, 'm', false, H * 0.88);
    });
    glyph('$', wide(480), 40, 40, g => {
        const r = g.w - l, middle = CAP / 2 + 4, bend = (CAP - H - middle) * 0.56, c = g.w / 2, top = CAP - H / 2, s = V * 0.8;
        g.stroke(from(r - 6, top - tip(88)).v(c, top).h(l + 10, top - bend).v(c, middle).h(r, middle - bend).v(c, H / 2).h(l, H / 2 + tip(88)));
        g.stem(c - s / 2, CAP - H, CAP + 92, null, s);
        g.stem(c - s / 2, -92, H, null, s);
    });
    glyph('%', wide(712), 36, 36, g => {
        const s = { v: V * 0.78, h: H * 0.78 };
        g.ring(0, CAP * 0.51, g.w * 0.42, CAP + OV, s);
        g.diag(g.w * 0.22, 0, g.w * 0.78, CAP, V * 0.78);
        g.ring(g.w * 0.58, -OV, g.w, CAP * 0.49, s);
    });
    glyph('&', wide(594), 38, 16, g => {
        const s = { v: V * 0.92, h: H * 0.92 };
        g.ring(g.w * 0.12, CAP * 0.49, g.w * 0.66, CAP + OV, s);
        g.stroke(from(g.w * 0.34, CAP * 0.55).h(l, CAP * 0.27).v(g.w * 0.42, B).h(g.w - l - 24, CAP * 0.42), s);
        g.diag(g.w - V * 0.62, 0, g.w * 0.34, CAP * 0.55, V * 0.92);
    });
    glyph('@', wide(770), 40, 40, g => {
        const v = V * 0.72, h = H * 0.72, x = g.w * 0.66;
        g.ring(g.w * 0.28, CAP * 0.15, x, CAP * 0.63, { v, h });
        g.stem(x - v, CAP * 0.15, CAP * 0.63, null, v);
        g.stroke(from(x - v / 2, CAP * 0.3).v(g.w * 0.76, CAP * 0.14).h(g.w - v / 2, CAP * 0.42)
            .v(g.w * 0.51, CAP * 0.92).h(v / 2, CAP * 0.36).v(g.w * 0.52, -CAP * 0.17).h(g.w * 0.78, -CAP * 0.17 + tip(64)), { v, h });
    });
    glyph('©', wide(740), 40, 40, g => {
        const s = { v: V * 0.66, h: H * 0.66 }, x = g.w / 2, y = CAP / 2, r = CAP * 0.2;
        g.ring(0, -OV, g.w, CAP + OV, s);
        g.stroke(from(x + r, y + r - tip(54)).v(x, y + r).h(x - r, y).v(x, y - r).h(x + r, y - r + tip(54)), s);
    });
    glyph('•', 200, 70, 70, g => g.disc(100, XH * 0.52, 100));
    glyph('·', DOT * 0.9, F, F, g => g.disc(DOT * 0.45, XH * 0.52, DOT * 0.45));
    glyph('°', 260, 40, 40, g => g.ring(0, CAP - 250, 260, CAP + OV, { v: V * 0.66, h: H * 0.66 }));
    const chevron = (g, x) => g.line([[x + 150, XH * 0.83], [x + V * 0.55, XH * 0.47], [x + 150, XH * 0.11]], V * 0.82);
    glyph('«', 360, 36, 36, g => { chevron(g, 0); chevron(g, 190); });
    derive('»', '«', 'mirror');
    glyph('→', 640, 40, 40, g => {
        const y = CAP * 0.4;
        g.bar(0, g.w - V * 0.7, y, 'm', false, H * 0.92);
        g.line([[g.w - 200, y + 180], [g.w - V * 0.45, y], [g.w - 200, y - 180]], V * 0.9);
    });
    derive('←', '→', 'mirror');
    glyph('↑', 440, 40, 40, g => {
        const x = g.w / 2;
        g.stem(x - V / 2, 0, CAP - V * 0.7);
        g.line([[x - 180, CAP - 200], [x, CAP - V * 0.45], [x + 180, CAP - 200]], V * 0.9);
    });
    glyph('↓', 440, 40, 40, g => {
        const x = g.w / 2;
        g.stem(x - V / 2, V * 0.7, CAP);
        g.line([[x - 180, 200], [x, V * 0.45], [x + 180, 200]], V * 0.9);
    });
    glyph('✓', 580, 40, 40, g => g.line([[V * 0.4, CAP * 0.38], [g.w * 0.36, CAP * 0.1], [g.w - V * 0.4, CAP * 0.68]]));
    glyph('×', 400, 46, 46, g => {
        const y = CAP * 0.4, x = g.w / 2;
        g.line([[x - 170, y - 170], [x + 170, y + 170]], V * 0.86);
        g.line([[x - 170, y + 170], [x + 170, y - 170]], V * 0.86);
    });

    // Accented letters: the base letter plus a mark
    const marks = {
        acute: (g, x, y) => g.diag(x - 26, y + 62, x + 54, y + (y === CAP ? 188 : 210), V * 0.88),
        tilde: (g, x, y) => {
            const lift = y === CAP ? 100 : 122;
            g.stroke(from(x - 128, y + lift - 30).curve(x - 92, y + lift + 68, x - 34, y + lift + 40, x, y + lift + 12)
                .curve(x + 34, y + lift - 16, x + 92, y + lift - 44, x + 128, y + lift + 54), { v: V * 0.7, h: H * 0.72 });
        },
        dieresis: (g, x, y) => {
            g.dot(x - 96, y + 82 + DOT * 0.4, DOT * 0.86);
            g.dot(x + 96, y + 82 + DOT * 0.4, DOT * 0.86);
        }
    };
    function accented(char, base, mark) {
        const letter = glyphs.get(base === 'i' ? 'ı' : base);
        const xs = letter.outlines.flat().map(p => p.x);
        const middle = (Math.min(...xs) + Math.max(...xs)) / 2;
        const height = base === base.toLowerCase() ? XH : CAP;
        glyph(char, letter.width, 0, 0, g => marks[mark](g, middle, height));
        glyphs.get(char).outlines.unshift(...letter.outlines);
    }
    for (const [chars, bases, mark] of [['áéíóúÁÉÍÓÚ', 'aeiouAEIOU', 'acute'], ['üÜ', 'uU', 'dieresis'], ['ñÑ', 'nN', 'tilde']]) {
        [...chars].forEach((char, i) => accented(char, bases[i], mark));
    }

    return glyphs;
}

// --- KERNING ---

const PAIRS = [
    ['T', 'aáeéoócdgqs', -72], ['T', 'uúrwyv', -48], ['T', '.,', -96], ['T', 'A', -52],
    ['A', 'TVWY', -56], ['A', 'vwy', -28], ['VW', 'A', -48], ['V', 'aáeéoó', -36], ['VW', '.,', -68],
    ['Y', 'A', -60], ['Y', 'aáeéoó', -56], ['Y', '.,', -84], ['L', 'TVWY', -66], ['L', 'y', -30],
    ['F', '.,', -84], ['F', 'A', -36], ['P', '.,', -96], ['P', 'A', -44], ['r', '.,', -52],
    ['A', '\'"’”', -44], ['L', '\'"’”', -70], ['y', '.,', -40]
];

// --- FONT FILE ---

const u16 = (...values) => {
    const buffer = Buffer.alloc(values.length * 2);
    values.forEach((value, i) => buffer.writeUInt16BE(value & 0xFFFF, i * 2));
    return buffer;
};
const u32 = (...values) => {
    const buffer = Buffer.alloc(values.length * 4);
    values.forEach((value, i) => buffer.writeUInt32BE(value >>> 0, i * 4));
    return buffer;
};
const pad = buffer => Buffer.concat([buffer, Buffer.alloc((4 - buffer.length % 4) % 4)]);
const checksum = buffer => {
    const padded = pad(buffer);
    let sum = 0;
    for (let i = 0; i < padded.length; i += 4) sum = (sum + padded.readUInt32BE(i)) >>> 0;
    return sum;
};
const searchFields = (count, size) => {
    const power = Math.floor(Math.log2(count));
    return [2 ** power * size, power, (count - 2 ** power) * size];
};

function encodeGlyph(outlines) {
    if (!outlines.length) return Buffer.alloc(0);
    const points = outlines.flat();
    const xs = points.map(p => p.x), ys = points.map(p => p.y);
    const ends = [];
    outlines.reduce((total, outline) => { ends.push(total + outline.length - 1); return total + outline.length; }, 0);

    const flags = [], dx = [], dy = [];
    let px = 0, py = 0;
    points.forEach((p, i) => {
        let flag = (p.on ? 1 : 0) | (i === 0 ? 0x40 : 0); // 0x40: the outlines overlap
        const write = (delta, bytes, short, same) => {
            if (delta === 0) flag |= same;
            else if (Math.abs(delta) < 256) { flag |= short | (delta > 0 ? same : 0); bytes.push(Buffer.from([Math.abs(delta)])); }
            else bytes.push(u16(delta));
        };
        write(p.x - px, dx, 0x02, 0x10);
        write(p.y - py, dy, 0x04, 0x20);
        px = p.x;
        py = p.y;
        flags.push(flag);
    });
    return pad(Buffer.concat([
        u16(outlines.length, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)),
        u16(...ends), u16(0), Buffer.from(flags), ...dx, ...dy
    ]));
}

function buildFont({ style, weight, V, H }) {
    const glyphs = design({ V, H });
    const chars = [...glyphs.keys()].sort((a, b) => a.codePointAt(0) - b.codePointAt(0));
    const notdef = { width: 500, outlines: [polygon([[50, 0], [50, CAP], [450, CAP], [450, 0]]), polygon([[110, 60], [390, 60], [390, CAP - 60], [110, CAP - 60]]).reverse()] };
    const list = [notdef, ...chars.map(char => glyphs.get(char))];
    const id = new Map(chars.map((char, i) => [char, i + 1]));
    const boxes = list.map(glyph => {
        const points = glyph.outlines.flat();
        if (!points.length) return null;
        const xs = points.map(p => p.x), ys = points.map(p => p.y);
        return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
    });
    const inked = boxes.filter(Boolean);
    const bounds = {
        x0: Math.min(...inked.map(b => b.x0)), y0: Math.min(...inked.map(b => b.y0)),
        x1: Math.max(...inked.map(b => b.x1)), y1: Math.max(...inked.map(b => b.y1))
    };

    const data = list.map(glyph => encodeGlyph(glyph.outlines));
    const offsets = [0];
    data.forEach(chunk => offsets.push(offsets[offsets.length - 1] + chunk.length));

    // Character map (format 4): one segment per run of consecutive characters.
    const segments = [];
    chars.forEach(char => {
        const code = char.codePointAt(0);
        const last = segments[segments.length - 1];
        if (last && code === last.end + 1) last.end = code;
        else segments.push({ start: code, end: code, delta: id.get(char) - code });
    });
    segments.push({ start: 0xFFFF, end: 0xFFFF, delta: 1 });
    const map = Buffer.concat([
        u16(4, 16 + segments.length * 8, 0, segments.length * 2, ...searchFields(segments.length, 2)),
        u16(...segments.map(s => s.end), 0, ...segments.map(s => s.start)),
        u16(...segments.map(s => s.delta), ...segments.map(() => 0))
    ]);

    const names = {
        0: '(c) 2026 OKZGN (https://okzgn.com)', 1: 'Sheaf', 2: style, 3: `Sheaf ${style} 1.000`,
        4: `Sheaf ${style}`, 5: 'Version 1.000', 6: `Sheaf-${style}`, 13: 'MIT License'
    };
    const strings = Object.values(names).map(text => Buffer.from(text, 'utf16le').swap16());
    let position = 0;
    const records = Object.keys(names).map((key, i) => {
        const record = u16(3, 1, 0x409, Number(key), strings[i].length, position);
        position += strings[i].length;
        return record;
    });

    const kerning = [];
    for (const [lefts, rights, value] of PAIRS) {
        for (const a of lefts) {
            for (const b of rights) if (id.has(a) && id.has(b)) kerning.push([id.get(a), id.get(b), value]);
        }
    }
    kerning.sort((a, b) => a[0] - b[0] || a[1] - b[1]);

    const bold = weight >= 700;
    const widths = list.map(glyph => glyph.width).filter(Boolean);
    const since1904 = (Date.UTC(2026, 11, 30) - Date.UTC(1904, 0, 1)) / 1000;
    const tables = {
        'OS/2': Buffer.concat([
            u16(4, Math.round(widths.reduce((a, b) => a + b, 0) / widths.length), weight, 5, 0),
            u16(650, 600, 0, 75, 650, 600, 0, 350, 50, 300, 0x0800),
            Buffer.from([2, 11, bold ? 8 : 5, 2, 2, 2, 2, 2, 2, 4]),
            u32(0x80000007, 0x8020, 0, 0), Buffer.from('OKZG'),
            u16(bold ? 0x20 : 0x40, 32, Math.min(0xFFFF, chars[chars.length - 1].codePointAt(0))),
            u16(900, -280, 0, 960, 300), u32(1, 0), u16(XH, CAP, 0, 32, 2)
        ]),
        cmap: Buffer.concat([u16(0, 2, 0, 3), u32(20), u16(3, 1), u32(20), map]),
        glyf: Buffer.concat(data),
        head: Buffer.concat([
            u32(0x00010000, 0x00010000, 0, 0x5F0F3CF5), u16(3, 1000),
            u32(0, since1904, 0, since1904),
            u16(bounds.x0, bounds.y0, bounds.x1, bounds.y1, bold ? 1 : 0, 8, 2, 1, 0)
        ]),
        hhea: Buffer.concat([
            u32(0x00010000),
            u16(900, -280, 0, Math.max(...widths), Math.min(...inked.map(b => b.x0)),
                Math.min(...list.map((g, i) => boxes[i] ? g.width - boxes[i].x1 : g.width)), bounds.x1, 1, 0, 0, 0, 0, 0, 0, 0, list.length)
        ]),
        hmtx: Buffer.concat(list.map((glyph, i) => u16(glyph.width, boxes[i] ? boxes[i].x0 : 0))),
        kern: Buffer.concat([
            u16(0, 1, 0, 14 + kerning.length * 6, 1, kerning.length, ...searchFields(kerning.length, 6)),
            ...kerning.map(pair => u16(...pair))
        ]),
        loca: u32(...offsets),
        maxp: Buffer.concat([
            u32(0x00010000),
            u16(list.length, Math.max(...list.map(g => g.outlines.flat().length)),
                Math.max(...list.map(g => g.outlines.length)), 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0)
        ]),
        name: Buffer.concat([u16(0, records.length, 6 + records.length * 12), ...records, ...strings]),
        post: Buffer.concat([u32(0x00030000, 0), u16(-100, 60), u32(0, 0, 0, 0, 0)])
    };
    return tables;
}

/** Packs the tables as WOFF, filling in the whole-font checksum first. */
function toWoff(tables) {
    const tags = Object.keys(tables).sort();
    let offset = 12 + tags.length * 16;
    const directory = tags.map(tag => {
        const entry = Buffer.concat([Buffer.from(tag), u32(checksum(tables[tag]), offset, tables[tag].length)]);
        offset += pad(tables[tag]).length;
        return entry;
    });
    const sfnt = Buffer.concat([u32(0x00010000), u16(tags.length, ...searchFields(tags.length, 16)), ...directory, ...tags.map(tag => pad(tables[tag]))]);
    const headSum = checksum(tables.head);
    tables.head.writeUInt32BE((0xB1B0AFBA - checksum(sfnt)) >>> 0, 8);

    let position = 44 + tags.length * 20;
    const entries = [], blobs = [];
    for (const tag of tags) {
        const table = tables[tag];
        const packed = zlib.deflateSync(table, { level: 9 });
        const blob = packed.length < table.length ? packed : table;
        entries.push(Buffer.concat([Buffer.from(tag), u32(position, blob.length, table.length, tag === 'head' ? headSum : checksum(table))]));
        blobs.push(pad(blob));
        position += pad(blob).length;
    }
    const header = Buffer.concat([Buffer.from('wOFF'), u32(0x00010000, position), u16(tags.length, 0), u32(sfnt.length), u16(1, 0), u32(0, 0, 0, 0, 0)]);
    return Buffer.concat([header, ...entries, ...blobs]);
}

for (const weight of WEIGHTS) {
    const file = path.join(__dirname, `sheaf-${weight.style.toLowerCase()}.woff`);
    const woff = toWoff(buildFont(weight));
    fs.writeFileSync(file, woff);
    console.log(`${path.basename(file)}: ${(woff.length / 1024).toFixed(1)} KB`);
}
