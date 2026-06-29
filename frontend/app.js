const SAMPLES = {
    text: {
        title: "Document Revision Comparison",
        algorithm: "histogram",
        textA: "The quick brown fox jumps over the lazy dog.\nThis is a standard text comparison example.\nWe can see how lines are matched.\nHistogram diff is great for aligning identical lines.\nMyers diff will also do this, but with different path minimization.",
        textB: "The quick brown fox jumps over the active dog.\nThis is a standard text comparison example.\nWe can see how lines are matched.\nHere is an added line in the middle.\nHistogram diff is great for aligning identical lines.\nMyers diff will also do this, but with different path minimization.\nAnother added line at the end."
    },
    code: {
        title: "Refactoring AST Comparison",
        algorithm: "gumtree",
        textA: "// Original C-like source code\nfunction calculate() {\n    var val = 10;\n    if (val > 5) {\n        return val + 1;\n    }\n    return 0;\n}",
        textB: "// Refactored source code\nfunction calculate() {\n    var x = 10;\n    if (x > 5) {\n        x = x + 2;\n        return x;\n    }\n    return 1;\n}"
    },
    sexpr: {
        title: "Hierarchical Tree Comparison (S-Expressions)",
        algorithm: "gumtree",
        textA: "(Program\n  (FunctionDecl main\n    (Parameters\n      (Identifier x)\n    )\n    (Block\n      (VarDecl y\n        (Literal 10)\n      )\n      (ReturnStatement\n        (Identifier x)\n      )\n    )\n  )\n)",
        textB: "(Program\n  (FunctionDecl main\n    (Parameters\n      (Identifier x)\n    )\n    (Block\n      (VarDecl y\n        (Literal 20)\n      )\n      (Assign y\n        (BinaryExpr +\n          (Identifier y)\n          (Literal 5)\n        )\n      )\n      (ReturnStatement\n        (Identifier y)\n      )\n    )\n  )\n)"
    }
};

const app = {
    state: {
        history: [],
        loading: false
    },

    escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    },
    
    elements: {
        historyList: document.getElementById('history-list'),
        titleInput: document.getElementById('title-input'),
        textA: document.getElementById('textA'),
        textB: document.getElementById('textB'),
        runBtn: document.getElementById('run-diff-btn'),
        errorMsg: document.getElementById('error-message'),
        loadingState: document.getElementById('loading-state'),
        emptyState: document.getElementById('empty-state'),
        diffContainer: document.getElementById('diff-output-container'),
        diffViewer: document.getElementById('diff-viewer'),
        algoBadge: document.getElementById('viz-algo-badge'),
        benchmarkContainer: document.getElementById('benchmark-dashboard')
    },

    init() {
        this.elements.runBtn.addEventListener('click', () => this.runDiff());
        this.loadHistory();
    },

    loadSample(type) {
        const sample = SAMPLES[type];
        if (sample) {
            this.elements.titleInput.value = sample.title;
            this.elements.textA.value = sample.textA;
            this.elements.textB.value = sample.textB;
            
            this.hideDiff();
        }
    },

    showError(msg) {
        this.elements.errorMsg.textContent = msg;
        this.elements.errorMsg.classList.remove('hidden');
        setTimeout(() => this.elements.errorMsg.classList.add('hidden'), 5000);
    },

    setLoading(isLoading) {
        this.state.loading = isLoading;
        this.elements.runBtn.disabled = isLoading;
        if (isLoading) {
            this.elements.emptyState.classList.add('hidden');
            this.elements.diffContainer.classList.add('hidden');
            this.elements.loadingState.classList.remove('hidden');
        } else {
            this.elements.loadingState.classList.add('hidden');
        }
    },

    hideDiff() {
        this.elements.emptyState.classList.remove('hidden');
        this.elements.diffContainer.classList.add('hidden');
        this.elements.benchmarkContainer.classList.add('hidden');
    },

    async loadHistory() {
        try {
            const res = await fetch('/api/history');
            if (!res.ok) throw new Error('Failed to load history');
            this.state.history = await res.json();
            this.renderHistory();
        } catch (err) {
            console.error('History error:', err);
            this.elements.historyList.innerHTML = '<div class="empty-text">Failed to connect to backend</div>';
        }
    },

    renderHistory() {
        if (this.state.history.length === 0) {
            this.elements.historyList.innerHTML = '<div class="empty-text">No past comparisons.</div>';
            return;
        }

        this.elements.historyList.innerHTML = this.state.history.map(item => `
            <div class="history-item" onclick="app.loadComparison('${item._id}')">
                <div style="display:flex; justify-content:space-between;">
                    <div class="history-title">${this.escapeHtml(item.title)}</div>
                    <button class="delete-btn" onclick="app.deleteComparison(event, '${item._id}')">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                    </button>
                </div>
                <div class="history-meta">
                    <span class="badge badge-purple">Benchmark</span>
                    <span>${new Date(item.createdAt).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                </div>
            </div>
        `).join('');
    },

    getBadgeClass(algo) {
        if (algo === 'myers') return 'badge-purple';
        if (algo === 'histogram') return 'badge-cyan';
        return 'badge-yellow';
    },

    async loadComparison(id) {
        this.setLoading(true);
        try {
            const res = await fetch('/api/history/' + id);
            if (!res.ok) throw new Error('Failed to fetch record');
            const data = await res.json();
            
            this.elements.titleInput.value = data.title;
            this.elements.textA.value = data.textA;
            this.elements.textB.value = data.textB;
            
            if (data.algorithm === 'benchmark') {
                this.renderBenchmarkOutput(data);
            } else {
                this.renderDiffOutput(data);
            }
        } catch (err) {
            this.showError('Error loading comparison: ' + err.message);
            this.hideDiff();
        } finally {
            this.setLoading(false);
        }
    },

    async deleteComparison(e, id) {
        e.stopPropagation();
        try {
            await fetch('/api/history/' + id, { method: 'DELETE' });
            this.loadHistory();
        } catch (err) {
            console.error(err);
        }
    },

    async runDiff() {
        const title = this.elements.titleInput.value.trim();
        const algorithm = 'benchmark';
        const textA = this.elements.textA.value;
        const textB = this.elements.textB.value;

        if (!title || !textA || !textB) {
            this.showError('Please fill all fields');
            return;
        }

        this.setLoading(true);
        try {
            const endpoint = '/api/benchmark';
            const res = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ title, textA, textB, algorithm })
            });

            if (!res.ok) {
                const errData = await res.json();
                throw new Error(errData.error || 'Server Error');
            }

            const data = await res.json();
            if (data.algorithm === 'benchmark') {
                this.renderBenchmarkOutput(data);
            } else {
                this.renderDiffOutput(data);
            }
            this.loadHistory();
        } catch (err) {
            this.showError(err.message);
            this.hideDiff();
        } finally {
            this.setLoading(false);
        }
    },

    renderDiffOutput(data) {
        this.elements.emptyState.classList.add('hidden');
        this.elements.benchmarkContainer.classList.add('hidden');
        this.elements.diffContainer.classList.remove('hidden');
        
        this.elements.algoBadge.textContent = data.algorithm;
        this.elements.algoBadge.className = 'badge ' + this.getBadgeClass(data.algorithm);

        const diffResult = data.diffResult.diff || data.diffResult;

        if (data.algorithm === 'gumtree') {
            this.elements.diffViewer.innerHTML = '<div style="width:100%; padding: 1rem; overflow:auto; background: rgba(0,0,0,0.2); font-family: monospace; font-size: 0.85rem; color: #a7f3d0;"><pre>' + this.escapeHtml(JSON.stringify(diffResult, null, 2)) + '</pre></div>';
            return;
        }

        const rows = [];
        let i = 0;
        
        while (i < diffResult.length) {
            if (diffResult[i].type === 'equal') {
                rows.push({ left: diffResult[i], right: diffResult[i] });
                i++;
            } else {
                const deletes = [];
                const inserts = [];
                while (i < diffResult.length && diffResult[i].type !== 'equal') {
                    if (diffResult[i].type === 'delete') deletes.push(diffResult[i]);
                    else if (diffResult[i].type === 'insert') inserts.push(diffResult[i]);
                    i++;
                }
                const maxLen = Math.max(deletes.length, inserts.length);
                for (let k = 0; k < maxLen; k++) {
                    rows.push({ left: deletes[k] || null, right: inserts[k] || null });
                }
            }
        }

        const renderPane = (side, title) => {
            let html = '<div class="split-pane"><div class="pane-header">' + title + '</div><div class="diff-table">';
                
            rows.forEach(row => {
                const item = side === 'left' ? row.left : row.right;
                if (!item) {
                    html += '<div class="diff-row"><div class="diff-num"></div><div class="diff-line empty-line"></div></div>';
                } else {
                    const typeClass = item.type === 'insert' ? 'row-insert' : (item.type === 'delete' ? 'row-delete' : 'row-equal');
                    const num = side === 'left' ? item.lineNoA : item.lineNoB;
                    const safeLine = this.escapeHtml(item.line || '');
                    html += '<div class="diff-row ' + typeClass + '"><div class="diff-num">' + (num || '') + '</div><div class="diff-line">' + (safeLine || ' ') + '</div></div>';
                }
            });
            
            html += '</div></div>';
            return html;
        };

        this.elements.diffViewer.innerHTML = renderPane('left', 'Original (File A)') + renderPane('right', 'Modified (File B)');
    },

    renderBenchmarkOutput(data) {
        this.elements.emptyState.classList.add('hidden');
        this.elements.diffContainer.classList.add('hidden');
        this.elements.benchmarkContainer.classList.remove('hidden');

        const cardsContainer = document.querySelector('.benchmark-cards');
        const chartsContainer = document.querySelector('.benchmark-charts');
        
        const algos = ['myers', 'histogram', 'gumtree'];
        const results = data.diffResult;

        let maxTime = 1;
        let maxMem = 1;
        algos.forEach(algo => {
            if (results[algo] && results[algo].stats) {
                if (results[algo].stats.time_ms > maxTime) maxTime = results[algo].stats.time_ms;
                if (results[algo].stats.memory_kb > maxMem) maxMem = results[algo].stats.memory_kb;
            }
        });

        if (maxTime === 0) maxTime = 1;
        if (maxMem === 0) maxMem = 1;

        cardsContainer.innerHTML = algos.map(algo => {
            const res = results[algo];
            if (!res || !res.stats) return '';
            const time = res.stats.time_ms;
            const mem = res.stats.memory_kb;
            
            let timeColor = time === maxTime ? 'val-slow' : 'val-fast';
            if (time > 0 && time < maxTime && maxTime > 1) timeColor = 'val-med';
            if (maxTime === time && time === 0) timeColor = 'val-fast';

            return `
                <div class="bench-card" onclick="app.viewBenchmarkDiff('${algo}', '${data._id}')">
                    <div class="bench-header">
                        <span class="bench-title" style="text-transform: capitalize;">${algo}</span>
                        <span class="badge ${this.getBadgeClass(algo)}">View Diff</span>
                    </div>
                    <div style="display:flex; flex-direction:column; gap:0.25rem;">
                        <div class="stat-row">
                            <span class="stat-label">Execution Time</span>
                            <span class="stat-value ${timeColor}">${time} ms</span>
                        </div>
                        <div class="stat-row">
                            <span class="stat-label">Peak Memory</span>
                            <span class="stat-value">${(mem / 1024).toFixed(2)} MB</span>
                        </div>
                    </div>
                </div>
            `;
        }).join('');

        const renderChart = (title, prop, max, suffix) => {
            return `
                <div class="chart-section">
                    <h3>${title}</h3>
                    ${algos.map(algo => {
                        if (!results[algo] || !results[algo].stats) return '';
                        const val = results[algo].stats[prop];
                        const pct = Math.max(2, (val / max) * 100);
                        return `
                        <div class="chart-bar-container">
                            <div class="chart-label" style="text-transform:capitalize;">${algo}</div>
                            <div class="chart-track">
                                <div class="chart-fill fill-${algo}" style="width: ${pct}%"></div>
                            </div>
                            <div class="chart-value">${val} ${suffix}</div>
                        </div>
                        `;
                    }).join('')}
                </div>
            `;
        };

        chartsContainer.innerHTML = 
            renderChart('Time Taken (ms)', 'time_ms', maxTime, 'ms') + 
            renderChart('Peak Memory (KB)', 'memory_kb', maxMem, 'KB');

        this.currentBenchmarkData = data;
    },

    viewBenchmarkDiff(algo, benchmarkId) {
        if (!this.currentBenchmarkData || this.currentBenchmarkData._id !== benchmarkId) return;
        const algoData = this.currentBenchmarkData.diffResult[algo];
        
        this.renderDiffOutput({
            algorithm: algo,
            diffResult: algoData,
            _id: benchmarkId
        });
    }
};

document.addEventListener('DOMContentLoaded', () => app.init());
