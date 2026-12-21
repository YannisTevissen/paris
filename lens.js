import * as THREE from "./vendor/three.module.js";

// Work after SMAA in display space. Store log distance in the unused alpha
// channel so the next frame can reject samples revealed by a moving edge.
export const lensShader = {
  name: "RideLens",
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    tPrevious: { value: null },
    reprojection: { value: new THREE.Matrix4() },
    clipRange: { value: new THREE.Vector2() },
    lens: { value: new THREE.Vector3() },
    persistence: { value: 0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    }`,
  fragmentShader: `
    #include <packing>
    uniform sampler2D tDiffuse, tDepth, tPrevious;
    uniform mat4 reprojection;
    uniform vec2 clipRange;
    // Subject depth, end of sharp road, aperture radius at 720p.
    uniform vec3 lens;
    uniform float persistence;
    varying vec2 vUv;

    float meters(float d) {
      return -perspectiveDepthToViewZ(d, clipRange.x, clipRange.y);
    }

    // Symmetric, fixed disc. Randomizing the taps would make tiny lights swim.
    const vec2 taps[12] = vec2[12](
      vec2(.37,0.), vec2(0.,.37), vec2(-.37,0.), vec2(0.,-.37),
      vec2(.785,.325), vec2(.325,.785), vec2(-.325,.785), vec2(-.785,.325),
      vec2(-.785,-.325), vec2(-.325,-.785), vec2(.325,-.785), vec2(.785,-.325)
    );

    void main() {
      vec3 center = texture2D(tDiffuse,vUv).rgb;
      float raw = texture2D(tDepth,vUv).r;
      float z = meters(raw);
      vec2 size = vec2(textureSize(tDiffuse,0));
      vec2 px = 1. / size;
      float distant = smoothstep(0.,1.,1.-lens.y/z);
      float nearField = smoothstep(0.,1.4,lens.x*.48/z-1.);
      // Leave the entire sight line in focus, including distant windows.
      float edge = smoothstep(.205,.49,abs(vUv.x-.5));
      float radius = edge * max(distant,nearField) * min(2.,lens.z * size.y/720.);
      vec3 color = center;
      if (radius > .12) {
        vec3 sum = center * center;
        float weight = 1.;
        for (int i=0; i<12; ++i) {
          vec2 uv = vUv + taps[i] * radius * px;
          float neighbor = meters(texture2D(tDepth,uv).r);
          // Keep the rider, railings and obstacles out of background bokeh.
          float gate = distant > 0. ? smoothstep(.74,1.08,neighbor/lens.y)
                                    : 1.-smoothstep(.48,.72,neighbor/lens.x);
          vec3 c = texture2D(tDiffuse,uv).rgb;
          float w = gate * (1. + .4*smoothstep(.72,1.,max(c.r,max(c.g,c.b))));
          sum += c*c*w;
          weight += w;
        }
        color = mix(center,sqrt(sum / weight),smoothstep(.12,.77,radius));
      }

      // Reproject the previous view, with no jitter applied to the camera.
      // Moving subjects and newly visible geometry should lose history fast.
      float hold = persistence * smoothstep(lens.y,lens.y*2.7,z);
      if (hold > .01) {
        vec4 old = reprojection * vec4(vUv*2.-1.,raw*2.-1.,1.);
        vec2 uv = old.xy / max(old.w,.0001) * .5 + .5;
        if (old.w > 0. && all(greaterThan(uv,vec2(0.))) && all(lessThan(uv,vec2(1.)))) {
          vec4 past = texture2D(tPrevious,uv);
          float priorDepth = exp2(past.a * 12.)-1.;
          float error = abs(priorDepth - old.w*z) / max(1.,old.w*z);
          float change = length(past.rgb-color);
          hold *= 1.-smoothstep(.055,.24,error);
          hold *= 1.-smoothstep(.055,.26,change);
          hold *= 1.-smoothstep(3.,28.,length((vUv-uv)*size));
          color = mix(color,clamp(past.rgb,color-.062,color+.062),hold);
        }
      }
      gl_FragColor = vec4(color,log2(1.+z)/12.);
    }`,
};

export class LensHistory {
  constructor() {
    this.buffers = [0, 1].map(
      () =>
        new THREE.WebGLRenderTarget(1, 1, {
          type: THREE.UnsignedByteType,
          depthBuffer: false,
          stencilBuffer: false,
        })
    );
    this.invalidate();
  }

  invalidate() {
    this.valid = false;
    this.index = 0;
  }

  resize(w, h) {
    for (const buffer of this.buffers) buffer.setSize(w, h);
    this.invalidate();
  }

  resolve(renderer, pass, input, dt) {
    const next = this.buffers[this.index];
    const previous = this.buffers[1 - this.index];
    pass.uniforms.tPrevious.value = this.valid ? previous.texture : input.texture;
    pass.uniforms.persistence.value = this.valid && dt > 0 && dt < 0.09 ? Math.min(0.84, Math.exp(-dt * 16)) : 0;
    pass.render(renderer, next, input);
    this.index = 1 - this.index;
    this.valid = true;
    return next;
  }
}
