import { performance } from "node:perf_hooks";
import { MATRIX_OPS } from "../../src/lib/array/matrixOps.js";

const matrixA = [
    [1, 2, 3, 4, 5],
    [2, 3, 4, 5, 6],
    [3, 4, 5, 6, 7],
    [4, 5, 6, 7, 8],
    [5, 6, 7, 8, 9],
];

const matrixB = [
    [1, 0, 0, 0, 0],
    [0, 1, 0, 0, 0],
    [0, 0, 1, 0, 0],
    [0, 0, 0, 1, 0],
    [0, 0, 0, 0, 1],
];

const iterations = 1_000;
const runs = 15;

function runScenario() {
    return MATRIX_OPS.multiply.run(matrixA, { b: matrixB });
}

// Warm up V8 before measuring; these iterations are not included in the results.
for (let i = 0; i < 200; i++) {
    runScenario();
}

const times = [];

for (let run = 0; run < runs; run++) {
    const start = performance.now();

    for (let i = 0; i < iterations; i++) {
        runScenario();
    }

    const elapsed = performance.now() - start;
    times.push(elapsed);
    console.log(`Run ${run + 1}: ${elapsed.toFixed(2)} ms`);
}

times.sort((a, b) => a - b);
const median = times[Math.floor(times.length / 2)];

console.log(`\nRuns: ${runs}, Iterations per run: ${iterations}`);
console.log(`Median: ${median.toFixed(2)} ms for ${iterations} operations`);
console.log(`Median per operation: ${(median / iterations).toFixed(3)} ms`);
