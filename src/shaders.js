// Graphite point shader. kind 0 = soft pencil dot, 1 = four-point sparkle, 2 = hover ring.

export const vertexShader = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute float aOrder;
  attribute float aKind;
  uniform float uPixelRatio;
  uniform float uReveal;
  uniform float uSizeScale;
  varying float vAlpha;
  varying float vKind;

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float grow = smoothstep(aOrder - 0.002, aOrder + 0.03, uReveal);
    vAlpha = aAlpha * grow;
    vKind = aKind;
    gl_PointSize = aSize * uSizeScale * grow * uPixelRatio * (140.0 / -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;

export const fragmentShader = /* glsl */ `
  uniform vec3 uInk;
  varying float vAlpha;
  varying float vKind;

  float line(vec2 p, float width) {
    return (1.0 - smoothstep(0.0, width, abs(p.y))) * pow(max(0.0, 1.0 - abs(p.x)), 2.2);
  }

  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float d = length(p);
    float a;
    if (vKind < 0.5) {
      a = 1.0 - smoothstep(0.45, 1.0, d);
    } else if (vKind < 1.5) {
      float core = 1.0 - smoothstep(0.06, 0.16, d);
      float spikes = max(line(p, 0.03), line(p.yx, 0.03));
      vec2 q = mat2(0.7071, -0.7071, 0.7071, 0.7071) * p * 1.9;
      float small = max(line(q, 0.05), line(q.yx, 0.05)) * 0.55;
      a = max(core, max(spikes, small));
    } else {
      a = 1.0 - smoothstep(0.0, 0.07, abs(d - 0.82));
    }
    a *= vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(uInk, a);
  }
`;
