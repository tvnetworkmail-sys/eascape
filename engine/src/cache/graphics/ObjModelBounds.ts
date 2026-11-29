import zlib from 'zlib';

import ObjType from '#/cache/config/ObjType.js';
import Model from '#/cache/graphics/Model.js';
import FileStream from '#/io/FileStream.js';
import Packet from '#/io/Packet.js';

// EASCape: where an obj's model lands when the client draws it in a model component set by
// if_setobject (the chatbox item boxes, ~objbox). The client draws it from the model's own
// origin, ignoring the obj's 2d offsets, so tall or flat items sit off centre; this works out
// the box the drawn model covers so the scripts can centre it (ObjModelBounds.get).
//
// It follows the client exactly (webclient Client.ts TYPE_MODEL, Model.objRender, IfSetObject):
// the model is getModelUnlit(50) (so a countobj's 50-count model), turned by yan2d, viewed from
// xan2d at zoom2d * 100 / scale, and projected with Pix3D.zoom 512 around the component's centre.
// Only vertices a face draws count (drawnVertices).

const sinTable: Int32Array = new Int32Array(2048);
const cosTable: Int32Array = new Int32Array(2048);
for (let i: number = 0; i < 2048; i++) {
    sinTable[i] = (Math.sin(i * 0.0030679615757712823) * 65536.0) | 0;
    cosTable[i] = (Math.cos(i * 0.0030679615757712823) * 65536.0) | 0;
}

type Bounds = [minX: number, minY: number, maxX: number, maxY: number];

export default class ObjModelBounds {
    private static cache: FileStream | null = null;
    private static models: Map<number, Model | null> = new Map();
    private static drawn: Map<number, Uint8Array> = new Map();
    private static bounds: Map<string, Bounds> = new Map();

    static reset(): void {
        this.cache?.close();
        this.cache = null;
        this.models.clear();
        this.drawn.clear();
        this.bounds.clear();
    }

    private static loadModel(id: number): Model | null {
        if (this.models.has(id)) {
            return this.models.get(id)!;
        }

        let model: Model | null = null;
        try {
            this.cache ??= new FileStream('data/pack', false, true);
            const packed = this.cache.read(1, id, false);
            if (packed && packed.length > 2) {
                // stored with a 2-byte version trailer after the gzip data
                const data = new Uint8Array(zlib.gunzipSync(packed.subarray(0, packed.length - 2)));
                Model.unpack(id, data);
                const loaded = Model.fromId(id);
                if (loaded.vertexCount > 0) {
                    model = loaded;
                }
            }
        } catch (_e) {
            model = null;
        }

        this.models.set(id, model);
        return model;
    }

    // which vertices a drawn face uses: many item models carry spare vertices that no face uses
    // (the potato seed's lie well outside it), and a fully see-through face isn't seen either
    private static drawnVertices(id: number, model: Model): Uint8Array {
        const known = this.drawn.get(id);
        if (known) {
            return known;
        }

        const used = new Uint8Array(model.vertexCount);
        const info = Model.meta[id];
        if (info && info.data && info.faceOrientationsOffset >= 0 && info.faceVerticesOffset >= 0) {
            const orders = new Packet(info.data);
            orders.pos = info.faceOrientationsOffset;
            const indices = new Packet(info.data);
            indices.pos = info.faceVerticesOffset;
            const alphas = info.faceAlphasOffset >= 0 ? new Packet(info.data) : null;
            if (alphas) {
                alphas.pos = info.faceAlphasOffset;
            }

            let a = 0;
            let b = 0;
            let c = 0;
            let last = 0;
            for (let f = 0; f < model.faceCount; f++) {
                const order = orders.g1();
                if (order === 1) {
                    a = indices.gsmart() + last;
                    b = indices.gsmart() + a;
                    c = indices.gsmart() + b;
                    last = c;
                } else if (order === 2) {
                    b = c;
                    c = indices.gsmart() + last;
                    last = c;
                } else if (order === 3) {
                    a = c;
                    c = indices.gsmart() + last;
                    last = c;
                } else if (order === 4) {
                    const tmp = a;
                    a = b;
                    b = tmp;
                    c = indices.gsmart() + last;
                    last = c;
                }

                const alpha = alphas ? alphas.g1() : 0;
                if (alpha < 255 && a >= 0 && b >= 0 && c >= 0 && a < used.length && b < used.length && c < used.length) {
                    used[a] = 1;
                    used[b] = 1;
                    used[c] = 1;
                }
            }
        }

        if (used.indexOf(1) === -1) {
            used.fill(1);
        }

        this.drawn.set(id, used);
        return used;
    }

    // [minX, minY, maxX, maxY] in pixels from the component's centre, or null if the model isn't known
    static get(objId: number, scale: number): Bounds | null {
        const key = `${objId}:${scale}`;
        const known = this.bounds.get(key);
        if (known) {
            return known;
        }

        let obj: ObjType = ObjType.get(objId);
        if (obj.countobj && obj.countco) {
            let id: number = -1;
            for (let i: number = 0; i < 10; i++) {
                if (50 >= obj.countco[i] && obj.countco[i] !== 0) {
                    id = obj.countobj[i];
                }
            }
            if (id !== -1) {
                obj = ObjType.get(id);
            }
        }

        const model = this.loadModel(obj.model);
        if (!model || !model.vertexX || !model.vertexY || !model.vertexZ || scale <= 0) {
            return null;
        }

        const used = this.drawnVertices(obj.model, model);
        const zoom: number = ((obj.zoom2d * 100) / scale) | 0;
        const pitch: number = obj.xan2d & 0x7ff;
        const yaw: number = obj.yan2d & 0x7ff;
        const eyeY: number = (sinTable[pitch] * zoom) >> 16;
        const eyeZ: number = (cosTable[pitch] * zoom) >> 16;
        const sinYaw: number = sinTable[yaw];
        const cosYaw: number = cosTable[yaw];
        const sinPitch: number = sinTable[pitch];
        const cosPitch: number = cosTable[pitch];

        let minX: number = Infinity;
        let minY: number = Infinity;
        let maxX: number = -Infinity;
        let maxY: number = -Infinity;
        for (let v: number = 0; v < model.vertexCount; v++) {
            if (!used[v]) {
                continue;
            }

            let x: number = model.vertexX[v];
            let y: number = model.vertexY[v];
            let z: number = model.vertexZ[v];

            if (yaw !== 0) {
                const tmp: number = (z * sinYaw + x * cosYaw) >> 16;
                z = (z * cosYaw - x * sinYaw) >> 16;
                x = tmp;
            }

            y += eyeY;
            z += eyeZ;

            const tmp: number = (y * cosPitch - z * sinPitch) >> 16;
            z = (y * sinPitch + z * cosPitch) >> 16;
            y = tmp;

            if (z < 50) {
                continue;
            }

            const sx: number = ((x * 512) / z) | 0;
            const sy: number = ((y * 512) / z) | 0;
            if (sx < minX) minX = sx;
            if (sx > maxX) maxX = sx;
            if (sy < minY) minY = sy;
            if (sy > maxY) maxY = sy;
        }

        if (minX === Infinity) {
            return null;
        }

        const result: Bounds = [minX, minY, maxX, maxY];
        this.bounds.set(key, result);
        return result;
    }
}
