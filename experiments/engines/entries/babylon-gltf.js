// Payload probe: the benchmark runtime plus the glTF 2.0 loader.
import "@babylonjs/loaders/glTF/2.0";
import { SceneLoader } from "@babylonjs/core/Loading/sceneLoader";
export { BABYLON } from "./babylon.js";
export const GLTF = { SceneLoader };
