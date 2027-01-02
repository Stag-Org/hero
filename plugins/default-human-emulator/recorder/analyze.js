"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.quantiles = quantiles;
exports.summarize = summarize;
exports.toMarkdown = toMarkdown;
/**
 * Turns recordings from recorder.html (people) and from Hero (test/inputRecording.test.ts) into comparable features,
 * and prints them as a Markdown table, one column per recording (issue #53).
 *
 *   node analyze.js recordings/*.json > comparison.md
 */
const Fs = __importStar(require("fs"));
const Path = __importStar(require("path"));
function quantiles(values, qs = [0.1, 0.5, 0.9]) {
    if (!values.length)
        return [];
    const sorted = [...values].sort((a, b) => a - b);
    return qs.map(q => {
        const pos = (sorted.length - 1) * q;
        const low = Math.floor(pos);
        const high = Math.ceil(pos);
        return sorted[low] + (sorted[high] - sorted[low]) * (pos - low);
    });
}
function fmtQ(values, digits = 1) {
    if (!values.length)
        return 'none';
    const [p10, p50, p90] = quantiles(values);
    return `${p50.toFixed(digits)} (${p10.toFixed(digits)} to ${p90.toFixed(digits)}), n=${values.length}`;
}
function topValues(values, max = 4) {
    if (!values.length)
        return 'none';
    const counts = new Map();
    for (const v of values)
        counts.set(v, (counts.get(v) ?? 0) + 1);
    return [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, max)
        .map(([v, n]) => `${v} ×${n}`)
        .join(', ');
}
function pct(part, total) {
    if (!total)
        return 'none';
    return `${Math.round((part / total) * 100)}% of ${total}`;
}
function movementsToTargets(events) {
    const movements = [];
    let points = [];
    for (const e of events) {
        // Motion during the preceding press does not belong to the next movement.
        if (e.type === 'mouseup')
            points = [];
        if (e.type === 'pointermove' && e.pointerType !== 'touch') {
            points.push({ t: e.t, x: e.clientX, y: e.clientY });
        }
        if (e.type === 'mousedown') {
            if (String(e.target).startsWith('target-') && points.length > 2) {
                const first = points[0];
                const last = { t: e.t, x: e.clientX, y: e.clientY };
                // Measure the same endpoints in both the path and straight-line distances.
                points.push(last);
                let pathLength = 0;
                let peakSpeed = 0;
                let peakSpeedT = first.t;
                for (let i = 1; i < points.length; i += 1) {
                    const d = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
                    pathLength += d;
                    const dt = points[i].t - points[i - 1].t;
                    if (dt > 0 && d / dt > peakSpeed) {
                        peakSpeed = d / dt;
                        peakSpeedT = points[i].t;
                    }
                }
                const straight = Math.hypot(last.x - first.x, last.y - first.y);
                // overshoot: some point is farther along the line than the end point, by more than 3px
                const ux = (last.x - first.x) / (straight || 1);
                const uy = (last.y - first.y) / (straight || 1);
                const overshoot = points.some(p => (p.x - first.x) * ux + (p.y - first.y) * uy > straight + 3);
                const duration = last.t - first.t;
                if (straight > 50) {
                    movements.push({
                        duration,
                        straight,
                        pathLength,
                        overshoot,
                        peakSpeedAt: duration > 0 ? (peakSpeedT - first.t) / duration : 0,
                    });
                }
            }
            points = [];
        }
    }
    return movements;
}
function summarize(recording) {
    const { events, environment } = recording;
    const features = {};
    const byType = (type) => events.filter(e => e.type === type);
    features.source = recording.source ?? 'person';
    features.os = /Windows/.test(environment.userAgent)
        ? 'Windows'
        : /Mac OS X/.test(environment.userAgent)
            ? 'macOS'
            : environment.platform;
    features.device = environment.device;
    features.complete = String(recording.complete);
    features['untrusted events'] = String(events.filter(e => !e.isTrusted).length);
    // pointer movement
    const moves = byType('pointermove');
    const intervals = [];
    for (let i = 1; i < moves.length; i += 1) {
        const dt = moves[i].t - moves[i - 1].t;
        if (dt > 0 && dt < 100)
            intervals.push(dt);
    }
    features['pointermove interval ms'] = fmtQ(intervals);
    features['coalesced events per pointermove'] = fmtQ(moves.map(m => (m.coalesced ? m.coalesced.length : 0)), 0);
    const coalescedGaps = [];
    for (const m of moves) {
        const c = m.coalesced ?? [];
        for (let i = 1; i < c.length; i += 1)
            coalescedGaps.push(c[i][0] - c[i - 1][0]);
    }
    features['interval inside coalesced ms'] = fmtQ(coalescedGaps);
    const mouseMoves = byType('mousemove');
    let movementMatches = 0;
    for (let i = 1; i < mouseMoves.length; i += 1) {
        const dx = mouseMoves[i].clientX - mouseMoves[i - 1].clientX;
        if (Math.abs(mouseMoves[i].movementX - dx) <= 1)
            movementMatches += 1;
    }
    features['movementX matches clientX change'] = pct(movementMatches, Math.max(mouseMoves.length - 1, 0));
    features['pointer fields'] = topValues(moves.map(m => `${m.pointerType} w${m.width} h${m.height} p${m.pressure}`), 2);
    const movements = movementsToTargets(events);
    features['move duration ms'] = fmtQ(movements.map(m => m.duration), 0);
    features['ms per 100 px'] = fmtQ(movements.map(m => (m.duration / m.straight) * 100), 0);
    features['path / straight distance'] = fmtQ(movements.map(m => m.pathLength / m.straight), 2);
    features['moves with overshoot'] = pct(movements.filter(m => m.overshoot).length, movements.length);
    features['peak speed at (fraction of move)'] = fmtQ(movements.map(m => m.peakSpeedAt), 2);
    // clicks
    const holds = [];
    const pressMoves = [];
    let down = null;
    for (const e of events) {
        if (e.type === 'mousedown')
            down = e;
        if (e.type === 'mouseup' && down) {
            holds.push(e.t - down.t);
            pressMoves.push(Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY));
            down = null;
        }
    }
    features['click hold ms'] = fmtQ(holds, 0);
    features['movement during press px'] = fmtQ(pressMoves, 1);
    features['pointerdown pressure'] = topValues(byType('pointerdown').map(e => e.pressure));
    features['click detail'] = topValues(byType('click').map(e => e.detail));
    const dbl = byType('dblclick').find(e => e.target === 'dbl');
    if (dbl) {
        const downs = events.filter(e => e.type === 'mousedown' && e.target === 'dbl' && e.t <= dbl.t);
        const ups = events.filter(e => e.type === 'mouseup' && e.target === 'dbl' && e.t <= dbl.t);
        if (downs.length >= 2 && ups.length >= 1) {
            features['double-click gap ms'] = (downs[downs.length - 1].t - ups[ups.length - 2 >= 0 ? ups.length - 2 : 0].t).toFixed(0);
        }
        features['double-click detail sequence'] = downs.map(d => d.detail).join(',');
    }
    else {
        features['double-click gap ms'] = 'no dblclick';
    }
    // wheel
    const wheels = byType('wheel');
    features['wheel events'] = String(wheels.length);
    features['wheel deltaY'] = topValues(wheels.map(w => Math.round(w.deltaY * 100) / 100), 5);
    features['wheel deltaMode'] = topValues(wheels.map(w => w.deltaMode));
    const wheelGaps = [];
    for (let i = 1; i < wheels.length; i += 1)
        wheelGaps.push(wheels[i].t - wheels[i - 1].t);
    features['wheel interval ms'] = fmtQ(wheelGaps.filter(x => x < 500), 0);
    // keys
    const keyHolds = [];
    const keyGaps = [];
    let overlaps = 0;
    const pressed = new Map();
    let lastDown = null;
    let keydowns = 0;
    for (const e of events) {
        if (e.type === 'keydown') {
            if (pressed.has(e.code))
                continue;
            keydowns += 1;
            if ([...pressed.keys()].some(code => !/Shift|Control|Alt|Meta/.test(code)))
                overlaps += 1;
            pressed.set(e.code, e.t);
            if (lastDown !== null)
                keyGaps.push(e.t - lastDown);
            lastDown = e.t;
        }
        if (e.type === 'keyup' && pressed.has(e.code)) {
            keyHolds.push(e.t - pressed.get(e.code));
            pressed.delete(e.code);
        }
    }
    features.keydowns = String(keydowns);
    features['key hold ms'] = fmtQ(keyHolds, 0);
    features['keydown to keydown ms'] = fmtQ(keyGaps.filter(x => x < 2000), 0);
    features['keydowns while another key is down'] = pct(overlaps, keydowns);
    const inputs = byType('input').filter(e => e.target === 'text');
    let inputsWithoutKey = 0;
    for (const input of inputs) {
        const before = events.filter(e => e.t <= input.t && e.t > input.t - 50 && e.type === 'keydown');
        if (!before.length)
            inputsWithoutKey += 1;
    }
    features['input events without a keydown'] = pct(inputsWithoutKey, inputs.length);
    features['inputType'] = topValues(inputs.map(e => e.inputType));
    features['keypress events'] = String(byType('keypress').length);
    // coordinates
    const offsets = events
        .filter(e => typeof e.screenX === 'number' && e.isTrusted)
        .map(e => `${Math.round(e.screenX - e.clientX)},${Math.round(e.screenY - e.clientY)}`);
    features['screenX-clientX, screenY-clientY'] = topValues(offsets, 3);
    const win = environment.window;
    features['window screenX, screenY'] = `${win.screenX},${win.screenY}`;
    return features;
}
function toMarkdown(recordings) {
    const summaries = recordings.map(r => summarize(r.recording));
    const keys = [...new Set(summaries.flatMap(s => Object.keys(s)))];
    const lines = [
        `| feature | ${recordings.map(r => r.name).join(' | ')} |`,
        `|---|${recordings.map(() => '---').join('|')}|`,
    ];
    for (const key of keys) {
        lines.push(`| ${key} | ${summaries.map(s => (s[key] ?? '').replace(/\|/g, '\\|')).join(' | ')} |`);
    }
    return lines.join('\n');
}
if (require.main === module) {
    const files = process.argv.slice(2);
    if (!files.length) {
        console.error('Usage: node analyze.js <recording.json>...');
        process.exit(1);
    }
    const recordings = files.map(file => ({
        name: Path.basename(file, '.json'),
        recording: JSON.parse(Fs.readFileSync(file, 'utf8')),
    }));
    // biome-ignore lint/suspicious/noConsole: prints to the console on purpose
    console.log(toMarkdown(recordings));
}
//# sourceMappingURL=analyze.js.map