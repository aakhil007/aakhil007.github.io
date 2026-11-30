import { Store, KEYS } from './store.js';

/* =========================================================
   Catan board generator — base game (3-4 players), official frame
   Not a game: it deals out a legal layout to copy onto the real
   pieces. Rules: 6 and 8 never adjacent; robber starts on desert.
========================================================= */
export const Catan = {
    root: null,
    onExit: null,
    board: null,   // { terrains[19], numbers[19] (0 = none), ports[9], strict }
    strict: false, // also forbid equal numbers on adjacent hexes
    geo: null,

    SIZE: 30,
    TERRAIN_POOL: [
        'forest', 'forest', 'forest', 'forest',
        'fields', 'fields', 'fields', 'fields',
        'pasture', 'pasture', 'pasture', 'pasture',
        'hills', 'hills', 'hills',
        'mountains', 'mountains', 'mountains',
        'desert'
    ],
    TOKEN_POOL: [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12],
    PORT_POOL: ['any', 'any', 'any', 'any', 'forest', 'fields', 'pasture', 'hills', 'mountains'],
    // The official frame has 9 fixed harbor slots on the 30 coast edges
    // (gaps of 3,2,2 edges repeating); only which harbor sits where is shuffled.
    PORT_SLOTS: [0, 4, 7, 10, 14, 17, 20, 24, 27],
    INFO: {
        forest:    { emoji: '🌲', color: '#2f7d3a', label: 'lumber' },
        fields:    { emoji: '🌾', color: '#d9b93c', label: 'grain' },
        pasture:   { emoji: '🐑', color: '#8fc653', label: 'wool' },
        hills:     { emoji: '🧱', color: '#c0623a', label: 'brick' },
        mountains: { emoji: '⛰️', color: '#7d8791', label: 'ore' },
        desert:    { emoji: '🏜️', color: '#dcc58f', label: 'desert' }
    },

    mount(container, onExit) {
        this.root = container;
        this.onExit = onExit;
        const saved = Store.get(KEYS.catanSave, null);
        this.strict = !!(saved && saved.strict);
        if (saved && this.isValidBoard(saved)) {
            this.board = saved;
        } else {
            this.newBoard();
            return;
        }
        this.render();
    },

    /* ---------- geometry (computed once) ---------- */
    layout() {
        if (this.geo) return this.geo;
        const S = this.SIZE;
        const hexes = [];
        for (let r = -2; r <= 2; r++) {
            for (let q = -2; q <= 2; q++) {
                if (Math.abs(q + r) > 2) continue;
                hexes.push({ q, r, x: S * Math.sqrt(3) * (q + r / 2), y: S * 1.5 * r, nbrs: [] });
            }
        }
        const at = (q, r) => hexes.findIndex((h) => h.q === q && h.r === r);
        const dirs = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
        const corner = (h, i) => {
            const a = (60 * i - 30) * Math.PI / 180;
            return [h.x + S * Math.cos(a), h.y + S * Math.sin(a)];
        };
        const edges = [];
        hexes.forEach((h, idx) => {
            dirs.forEach(([dq, dr]) => {
                const n = at(h.q + dq, h.r + dr);
                if (n >= 0) { h.nbrs.push(n); return; }
                // pointy-top: the edge facing a neighbor at screen angle a spans corners i and i+1
                const nx = S * Math.sqrt(3) * ((h.q + dq) + (h.r + dr) / 2) - h.x;
                const ny = S * 1.5 * (h.r + dr) - h.y;
                const i = (((Math.round(Math.atan2(ny, nx) * 180 / Math.PI / 60)) % 6) + 6) % 6;
                const a = corner(h, i), b = corner(h, (i + 1) % 6);
                const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
                edges.push({ a, b, mx, my, angle: Math.atan2(my, mx), hex: idx, side: i });
            });
        });
        edges.sort((e1, e2) => e1.angle - e2.angle);
        this.geo = { hexes, edges };
        return this.geo;
    },

    /* ---------- generation ---------- */
    shuffle(arr) {
        const a = arr.slice();
        for (let i = a.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [a[i], a[j]] = [a[j], a[i]];
        }
        return a;
    },

    numbersOk(numbers, strict) {
        const { hexes } = this.layout();
        for (let i = 0; i < hexes.length; i++) {
            if (!numbers[i]) continue;
            const red = numbers[i] === 6 || numbers[i] === 8;
            for (const n of hexes[i].nbrs) {
                if (!numbers[n]) continue;
                if (red && (numbers[n] === 6 || numbers[n] === 8)) return false;
                if (strict && numbers[n] === numbers[i]) return false;
            }
        }
        return true;
    },

    generate(strict) {
        const terrains = this.shuffle(this.TERRAIN_POOL);
        let numbers;
        do {
            const tokens = this.shuffle(this.TOKEN_POOL);
            numbers = terrains.map((t) => (t === 'desert' ? 0 : tokens.pop()));
        } while (!this.numbersOk(numbers, strict));
        return { terrains, numbers, ports: this.shuffle(this.PORT_POOL), strict: !!strict };
    },

    isValidBoard(b) {
        return b && Array.isArray(b.terrains) && b.terrains.length === 19 &&
            Array.isArray(b.numbers) && b.numbers.length === 19 &&
            Array.isArray(b.ports) && b.ports.length === 9 &&
            b.terrains.every((t) => this.INFO[t]);
    },

    newBoard() {
        this.board = this.generate(this.strict);
        Store.set(KEYS.catanSave, this.board);
        const stats = Store.get(KEYS.catan, { generated: 0 });
        stats.generated = (stats.generated || 0) + 1;
        Store.set(KEYS.catan, stats);
        this.render();
    },

    toggleStrict() {
        this.strict = !this.strict;
        this.newBoard();
    },

    /* ---------- rendering ---------- */
    boardSvg() {
        const S = this.SIZE;
        const { hexes, edges } = this.layout();
        const b = this.board;
        let svg = `<svg viewBox="-175 -165 350 330" role="img" aria-label="Catan board" aria-describedby="catan-desc">`;
        svg += `<rect x="-175" y="-165" width="350" height="330" rx="14" class="catan-sea"/>`;

        hexes.forEach((h, i) => {
            const info = this.INFO[b.terrains[i]];
            const pts = [0, 1, 2, 3, 4, 5].map((k) => {
                const a = (60 * k - 30) * Math.PI / 180;
                return (h.x + S * Math.cos(a)).toFixed(1) + ',' + (h.y + S * Math.sin(a)).toFixed(1);
            }).join(' ');
            svg += `<g><title>${info.label}${b.numbers[i] ? ' ' + b.numbers[i] : ''}</title>` +
                `<polygon points="${pts}" fill="${info.color}" class="catan-hex"/>`;
            if (b.numbers[i]) {
                const n = b.numbers[i];
                svg += `<text x="${h.x}" y="${h.y - 11}" class="catan-emoji" text-anchor="middle">${info.emoji}</text>` +
                    `<circle cx="${h.x}" cy="${h.y + 6}" r="11" class="catan-token"/>` +
                    `<text x="${h.x}" y="${h.y + 10.5}" text-anchor="middle" class="catan-num${n === 6 || n === 8 ? ' red' : ''}">${n}</text>`;
            } else {
                svg += `<text x="${h.x}" y="${h.y + 2}" class="catan-emoji big" text-anchor="middle">${info.emoji}</text>` +
                    `<text x="${h.x}" y="${h.y + 15}" class="catan-robber" text-anchor="middle">robber</text>`;
            }
            svg += `</g>`;
        });

        this.PORT_SLOTS.forEach((slot, k) => {
            const e = edges[slot];
            const len = Math.hypot(e.mx, e.my);
            const px = e.mx + (e.mx / len) * S * 0.9;
            const py = e.my + (e.my / len) * S * 0.9;
            const type = b.ports[k];
            const info = type === 'any' ? null : this.INFO[type];
            svg += `<g><title>${info ? '2:1 ' + info.label : '3:1 any'}</title>` +
                `<line x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${e.a[0].toFixed(1)}" y2="${e.a[1].toFixed(1)}" class="catan-pier"/>` +
                `<line x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${e.b[0].toFixed(1)}" y2="${e.b[1].toFixed(1)}" class="catan-pier"/>` +
                `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="12" class="catan-port" fill="${info ? info.color : '#e8e2cf'}"/>`;
            if (info) {
                svg += `<text x="${px.toFixed(1)}" y="${(py - 1).toFixed(1)}" text-anchor="middle" class="catan-pemoji">${info.emoji}</text>` +
                    `<text x="${px.toFixed(1)}" y="${(py + 9).toFixed(1)}" text-anchor="middle" class="catan-ratio">2:1</text>`;
            } else {
                svg += `<text x="${px.toFixed(1)}" y="${(py + 3.5).toFixed(1)}" text-anchor="middle" class="catan-ratio dark">3:1</text>`;
            }
            svg += `</g>`;
        });
        return svg + `</svg>`;
    },

    // Text version of the board: hexes by row/position, harbors by the hex edge they sit on.
    describe() {
        const { hexes, edges } = this.layout();
        const b = this.board;
        const SIDES = ['east', 'south-east', 'south-west', 'west', 'north-west', 'north-east'];
        const rowOf = (h) => h.r + 2;
        const posOf = (i) => hexes.slice(0, i).filter((h) => h.r === hexes[i].r).length + 1;
        const name = (i) => b.terrains[i] === 'desert' ? 'desert with the robber'
            : `${this.INFO[b.terrains[i]].label} ${b.numbers[i]}`;
        const rows = [];
        for (let r = 0; r < 5; r++) {
            const cells = hexes.map((h, i) => (rowOf(h) === r ? name(i) : null)).filter(Boolean);
            rows.push(`Row ${r + 1} of 5${r === 0 ? ' (top)' : r === 4 ? ' (bottom)' : ''}, left to right: ${cells.join(', ')}.`);
        }
        const ports = this.PORT_SLOTS.map((slot, k) => {
            const e = edges[slot];
            const type = b.ports[k];
            const what = type === 'any' ? '3:1 any resource' : `2:1 ${this.INFO[type].label}`;
            return `Harbor ${k + 1}: ${what}, on the ${SIDES[e.side]} edge of row ${rowOf(hexes[e.hex]) + 1} hex ${posOf(e.hex)}.`;
        });
        return rows.join(' ') + ' Harbors, clockwise starting from the west: ' + ports.join(' ');
    },

    render() {
        this.root.innerHTML = '';
        const h = document.createElement('div');
        h.innerHTML = `<span class="prompt">aakhil@universe:~/games$</span> ./catan`;

        const status = document.createElement('div');
        status.className = 'comment';
        status.textContent = '# robber starts on the desert — 6 and 8 never touch' +
            (this.strict ? ', no equal numbers touch' : '');

        const bar = document.createElement('div');
        bar.className = 'sudoku-bar';
        const stats = Store.get(KEYS.catan, { generated: 0 });
        bar.innerHTML = `<span class="comment">${stats.generated || 0} generated</span>`;
        const newBtn = document.createElement('button');
        newBtn.className = 'btn primary';
        newBtn.textContent = 'New';
        newBtn.onclick = () => this.newBoard();
        const strictBtn = document.createElement('button');
        strictBtn.className = 'btn' + (this.strict ? ' active' : '');
        strictBtn.textContent = this.strict ? 'Strict: on' : 'Strict: off';
        strictBtn.title = 'Strict also keeps equal numbers apart';
        strictBtn.onclick = () => this.toggleStrict();
        bar.append(newBtn, strictBtn);

        const board = document.createElement('div');
        board.className = 'catan-board';
        board.innerHTML = this.boardSvg();
        const desc = document.createElement('div');
        desc.id = 'catan-desc';
        desc.className = 'sr-only';
        desc.textContent = this.describe();
        board.appendChild(desc);

        this.root.append(h, status, bar, board, this.backToArcade());
    },

    backToArcade() {
        const wrap = document.createElement('div');
        const link = document.createElement('span');
        link.className = 'cd-link';
        link.textContent = '← back to games';
        link.setAttribute('role', 'button');
        link.tabIndex = 0;
        link.onclick = () => this.onExit();
        link.onkeydown = (e) => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.onExit(); }
        };
        wrap.appendChild(link);
        return wrap;
    }
};
