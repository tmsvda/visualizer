import test from "node:test";
import assert from "node:assert/strict";
import { captionFor, exportNodeAsPng, renderNodeToCanvas, siteHost, snapshotFilename } from "../src/lib/exportPng.js";

test("snapshot filenames are slugs with an optional step", () => {
    assert.equal(snapshotFilename({ page: "transpose", step: 6 }), "dsa-visualizer-transpose-step-6.png");
    assert.equal(snapshotFilename({ page: "2D Array" }), "dsa-visualizer-2d-array.png");
    assert.equal(snapshotFilename({ page: "  Matrix · Multiply!! " }), "dsa-visualizer-matrix-multiply.png");
    assert.equal(snapshotFilename({ page: "flood-fill", step: 0 }), "dsa-visualizer-flood-fill-step-0.png");
    assert.equal(snapshotFilename({ page: "flood-fill", step: 1.5 }), "dsa-visualizer-flood-fill.png");
    assert.equal(snapshotFilename({ page: "flood-fill", step: null }), "dsa-visualizer-flood-fill.png");
});

test("captions name the page, the step and the domain", () => {
    assert.equal(siteHost(), "visualizer-gold.vercel.app");
    assert.equal(captionFor({ name: "Spiral Traversal", step: 6, total: 14 }), "Spiral Traversal · step 6 of 14 · visualizer-gold.vercel.app");
    assert.equal(captionFor({ name: "2D Array Visualizer" }), "2D Array Visualizer · visualizer-gold.vercel.app");
    assert.equal(captionFor({ name: "Access", step: 1, total: 1 }), "Access · visualizer-gold.vercel.app");
    assert.equal(captionFor({ name: "X", step: "3", total: 5 }), "X · visualizer-gold.vercel.app");
});

function fakeBrowser(t, { children = [], blob = new Blob(["png"], { type: "image/png" }) } = {}) {
    const calls = [];
    const style = (overrides = {}) => ({
        display: "block", visibility: "visible", backgroundColor: "transparent",
        borderTopWidth: "0px", borderTopColor: "transparent", borderTopStyle: "solid",
        borderTopLeftRadius: "0px", opacity: "1", zIndex: "auto",
        color: "black", fontStyle: "normal", fontWeight: "400", fontSize: "14px", fontFamily: "sans-serif",
        getPropertyValue: () => "#123456", ...overrides,
    });
    const element = (rect, overrides = {}) => ({
        style: style(overrides), parentElement: null,
        getBoundingClientRect: () => rect,
        closest: () => null,
    });
    const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
    const root = element(rect(10, 20, 100, 50));
    root.querySelectorAll = () => children;
    root.getAnimations = () => [];
    children.forEach((child) => { child.parentElement = root; });

    const ctx = {};
    for (const method of ["scale", "fillRect", "beginPath", "roundRect", "rect", "fill", "stroke", "setLineDash", "fillText"]) {
        ctx[method] = (...args) => calls.push({ method, args, fillStyle: ctx.fillStyle });
    }
    const canvas = {
        getContext: () => ctx,
        toBlob: (callback, type) => {
            calls.push({ method: "toBlob", args: [type] });
            callback(blob);
        },
    };
    const link = { click: () => calls.push({ method: "click", href: link.href, download: link.download }) };
    const document = {
        fonts: { ready: Promise.resolve() },
        documentElement: { style: style() },
        body: { style: style() },
        createTreeWalker: () => ({ nextNode: () => null }),
        createElement: (tag) => tag === "canvas" ? canvas : link,
    };
    const globals = {
        document,
        NodeFilter: { SHOW_TEXT: 4 },
        getComputedStyle: (node) => node.style,
    };
    for (const [name, value] of Object.entries(globals)) {
        const previous = Object.getOwnPropertyDescriptor(globalThis, name);
        Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
        t.after(() => previous ? Object.defineProperty(globalThis, name, previous) : Reflect.deleteProperty(globalThis, name));
    }
    return { root, canvas, calls, element, rect, blob };
}

test("renders a canvas sized for the node and default padding and scale", async (t) => {
    const { root, canvas } = fakeBrowser(t);
    assert.equal(await renderNodeToCanvas(root), canvas);
    assert.equal(canvas.width, 296);
    assert.equal(canvas.height, 196);
});

test("respects custom scale and padding", async (t) => {
    const { root, canvas } = fakeBrowser(t);
    await renderNodeToCanvas(root, { scale: 3, padding: 10 });
    assert.equal(canvas.width, 360);
    assert.equal(canvas.height, 210);
});

test("adds caption space and draws the caption", async (t) => {
    const { root, canvas, calls } = fakeBrowser(t);
    await renderNodeToCanvas(root, { caption: "Step 1", scale: 1, padding: 10 });
    assert.equal(canvas.height, 96);
    assert.ok(calls.some((call) => call.method === "fillText" && call.args[0] === "Step 1"));
});

test("uses the nearest opaque ancestor as the canvas background", async (t) => {
    const { root, calls, element, rect } = fakeBrowser(t);
    root.parentElement = element(rect(0, 0, 200, 200), { backgroundColor: "rgb(12, 34, 56)" });
    await renderNodeToCanvas(root);
    assert.equal(calls.find((call) => call.method === "fillRect").fillStyle, "rgb(12, 34, 56)");
});

test("draws a visible background but skips hidden elements", async (t) => {
    const children = [];
    const { root, calls, element, rect } = fakeBrowser(t, { children });
    children.push(element(rect(20, 25, 30, 20), { backgroundColor: "red" }));
    children.push(element(rect(50, 25, 30, 20), { backgroundColor: "blue", display: "none" }));
    await renderNodeToCanvas(root);
    assert.deepEqual(calls.filter((call) => call.method === "fill").map((call) => call.fillStyle), ["red"]);
});

test("expands the canvas to include visible content outside the root", async (t) => {
    const children = [];
    const { root, canvas, element, rect } = fakeBrowser(t, { children });
    children.push(element(rect(0, 10, 150, 80), { backgroundColor: "red" }));
    await renderNodeToCanvas(root, { scale: 1, padding: 0 });
    assert.equal(canvas.width, 150);
    assert.equal(canvas.height, 80);
});

test("downloads the PNG with the requested filename and releases its URL", async (t) => {
    const { root, calls, blob } = fakeBrowser(t);
    const create = t.mock.method(URL, "createObjectURL", () => "blob:test");
    const revoke = t.mock.method(URL, "revokeObjectURL", () => {});
    let release;
    t.mock.method(globalThis, "setTimeout", (callback, delay) => { release = callback; assert.equal(delay, 1000); });

    assert.equal(await exportNodeAsPng(root, { filename: "example.png" }), blob);
    assert.equal(create.mock.callCount(), 1);
    assert.deepEqual(calls.find((call) => call.method === "click"), { method: "click", href: "blob:test", download: "example.png" });
    release();
    assert.equal(revoke.mock.calls[0].arguments[0], "blob:test");
});

test("does not download or create a URL when canvas cannot create a blob", async (t) => {
    const { root, calls } = fakeBrowser(t, { blob: null });
    const create = t.mock.method(URL, "createObjectURL", () => "blob:test");
    assert.equal(await exportNodeAsPng(root), null);
    assert.equal(create.mock.callCount(), 0);
    assert.equal(calls.some((call) => call.method === "click"), false);
});
