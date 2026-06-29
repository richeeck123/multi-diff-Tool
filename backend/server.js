const express = require('express');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const app = express();
app.use(express.json());

const frontendDir = path.join(__dirname, '..', 'frontend');
app.use(express.static(frontendDir));

const tempDir = path.join(__dirname, 'temp');
const dataDir = path.join(__dirname, 'data');
const historyPath = path.join(dataDir, 'history.json');
fs.mkdirSync(tempDir, { recursive: true });
fs.mkdirSync(dataDir, { recursive: true });

const loadHistory = () => {
    try {
        if (!fs.existsSync(historyPath)) return [];
        const parsed = JSON.parse(fs.readFileSync(historyPath, 'utf8'));
        return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
        console.error('History load error:', err.message);
        return [];
    }
};

let memoryHistory = loadHistory();

const saveHistory = () => {
    const tmpPath = historyPath + '.tmp';
    fs.writeFileSync(tmpPath, JSON.stringify(memoryHistory, null, 2), 'utf8');
    fs.renameSync(tmpPath, historyPath);
};

const persistHistory = () => {
    try {
        saveHistory();
        return true;
    } catch (err) {
        console.error('History save error:', err.message);
        return false;
    }
};

const removeFiles = (...files) => {
    files.forEach(file => {
        try { fs.unlinkSync(file); } catch (_) {}
    });
};

const enginePath = path.join(__dirname, 'diff_engine.exe');

app.post('/api/diff', (req, res) => {
    const { title, textA, textB, algorithm } = req.body;
    const allowedAlgorithms = new Set(['myers', 'histogram', 'gumtree']);
    
    if (!title || typeof textA !== 'string' || typeof textB !== 'string' || !allowedAlgorithms.has(algorithm)) {
        return res.status(400).json({ error: 'Missing required fields: title, textA, textB, algorithm' });
    }
    
    const requestId = `${Date.now()}_${process.pid}_${Math.random().toString(36).slice(2)}`;
    const fileAPath = path.join(tempDir, `temp_${requestId}_A.txt`);
    const fileBPath = path.join(tempDir, `temp_${requestId}_B.txt`);
    
    try {
        fs.writeFileSync(fileAPath, textA, 'utf8');
        fs.writeFileSync(fileBPath, textB, 'utf8');
    } catch (err) {
        return res.status(500).json({ error: 'Failed to write temporary files: ' + err.message });
    }
    
    if (!fs.existsSync(enginePath)) {
        removeFiles(fileAPath, fileBPath);
        return res.status(500).json({ error: 'C++ diff engine not found. Ensure it compiles successfully.' });
    }
    
    execFile(enginePath, [algorithm, fileAPath, fileBPath], { maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
        removeFiles(fileAPath, fileBPath);
        
        if (err) {
            console.error('Execution error:', err);
            console.error('stderr:', stderr);
            return res.status(500).json({ error: 'Failed to execute diff engine: ' + stderr });
        }
        
        try {
            const diffResult = JSON.parse(stdout);
            
            const record = {
                _id: 'mem_' + Date.now(),
                title: String(title).trim(),
                textA,
                textB,
                algorithm,
                diffResult,
                createdAt: new Date()
            };
            
            memoryHistory.unshift(record);
            if (!persistHistory()) {
                memoryHistory.shift();
                return res.status(500).json({ error: 'Failed to save comparison history' });
            }
            return res.json(record);
            
        } catch (parseErr) {
            console.error('JSON Parse error on output:', stdout);
            return res.status(500).json({ error: 'Failed to parse diff output: ' + parseErr.message });
        }
    });
});

const runAlgorithm = (algo, fileA, fileB) => {
    return new Promise((resolve, reject) => {
        execFile(enginePath, [algo, fileA, fileB], { maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
            if (err) return reject(new Error(stderr || err.message));
            try {
                resolve(JSON.parse(stdout));
            } catch (e) {
                reject(new Error("Failed to parse diff output"));
            }
        });
    });
};

app.post('/api/benchmark', async (req, res) => {
    const { title, textA, textB } = req.body;
    if (!title || typeof textA !== 'string' || typeof textB !== 'string') {
        return res.status(400).json({ error: 'Missing required fields' });
    }

    const requestId = `${Date.now()}_${process.pid}_${Math.random().toString(36).slice(2)}`;
    const fileAPath = path.join(tempDir, `temp_bench_${requestId}_A.txt`);
    const fileBPath = path.join(tempDir, `temp_bench_${requestId}_B.txt`);

    try {
        fs.writeFileSync(fileAPath, textA, 'utf8');
        fs.writeFileSync(fileBPath, textB, 'utf8');
    } catch (err) {
        return res.status(500).json({ error: 'Failed to write temporary files' });
    }

    if (!fs.existsSync(enginePath)) {
        removeFiles(fileAPath, fileBPath);
        return res.status(500).json({ error: 'C++ diff engine not found' });
    }

    try {
        const myersResult = await runAlgorithm('myers', fileAPath, fileBPath);
        const histogramResult = await runAlgorithm('histogram', fileAPath, fileBPath);
        const gumtreeResult = await runAlgorithm('gumtree', fileAPath, fileBPath);

        const record = {
            _id: 'mem_' + Date.now(),
            title: String(title).trim() + ' (Benchmark)',
            textA,
            textB,
            algorithm: 'benchmark',
            diffResult: {
                myers: myersResult,
                histogram: histogramResult,
                gumtree: gumtreeResult
            },
            createdAt: new Date()
        };

        memoryHistory.unshift(record);
        if (!persistHistory()) {
            memoryHistory.shift();
            return res.status(500).json({ error: 'Failed to save comparison history' });
        }
        res.json(record);
    } catch (err) {
        console.error("Benchmark error:", err);
        res.status(500).json({ error: err.message });
    } finally {
        removeFiles(fileAPath, fileBPath);
    }
});

app.get('/api/history', (req, res) => {
    return res.json(memoryHistory.map(h => ({ _id: h._id, title: h.title, algorithm: h.algorithm, createdAt: h.createdAt })));
});

app.get('/api/history/:id', (req, res) => {
    const { id } = req.params;
    const record = memoryHistory.find(h => h._id === id);
    if (!record) return res.status(404).json({ error: 'Record not found' });
    return res.json(record);
});

app.delete('/api/history/:id', (req, res) => {
    const { id } = req.params;
    const index = memoryHistory.findIndex(h => h._id === id);
    if (index === -1) return res.status(404).json({ error: 'Record not found' });
    const [removed] = memoryHistory.splice(index, 1);
    if (!persistHistory()) {
        memoryHistory.splice(index, 0, removed);
        return res.status(500).json({ error: 'Failed to update comparison history' });
    }
    return res.json({ success: true });
});

app.use((req, res) => {
    const indexHtml = path.join(frontendDir, 'index.html');
    if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
    } else {
        res.status(404).send('Not Found');
    }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log(`Multi DiffTool Engine listening on port ${PORT}`);
});
