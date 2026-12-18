// Benchmark bundle: only the PlayCanvas runtime the workload uses.
import {
  AppBase, AppOptions, createGraphicsDevice, CameraComponentSystem,
  Color, Entity, GraphNode, Mesh, MeshInstance, StandardMaterial,
  VertexBuffer, VertexFormat, Vec3, FogParams,
  PRIMITIVE_TRIANGLES, FILLMODE_NONE, RESOLUTION_FIXED,
  FOG_LINEAR, CULLFACE_BACK, CULLFACE_NONE, DEVICETYPE_WEBGL2,
} from "playcanvas";

export const PC = {
  AppBase, AppOptions, createGraphicsDevice, CameraComponentSystem,
  Color, Entity, GraphNode, Mesh, MeshInstance, StandardMaterial,
  VertexBuffer, VertexFormat, Vec3, FogParams,
  PRIMITIVE_TRIANGLES, FILLMODE_NONE, RESOLUTION_FIXED,
  FOG_LINEAR, CULLFACE_BACK, CULLFACE_NONE, DEVICETYPE_WEBGL2,
};
