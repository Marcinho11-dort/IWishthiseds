import { useGLTF } from '@react-three/drei'
import { LoadingManager } from 'three'
import { DRACOLoader, type GLTFLoader } from 'three-stdlib'
import wasm from 'three/examples/jsm/libs/draco/gltf/draco_decoder.wasm?url'
import wrapper from 'three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js?url'
import fallback from 'three/examples/jsm/libs/draco/gltf/draco_decoder.js?url'
import { asset } from '../../lib/asset'

// Resolve Draco's fixed filenames to Vite's local, versioned assets.
const files: Record<string, string> = {
  'draco_decoder.wasm': wasm,
  'draco_wasm_wrapper.js': wrapper,
  'draco_decoder.js': fallback,
}
const manager = new LoadingManager()
manager.setURLModifier(url => files[url] ?? url)
const decoder = new DRACOLoader(manager)
const configure = (loader: GLTFLoader) => loader.setDRACOLoader(decoder)

export function useLandsat() {
  return useGLTF(asset('/models/Landsat8.glb'), false, true, configure)
}
