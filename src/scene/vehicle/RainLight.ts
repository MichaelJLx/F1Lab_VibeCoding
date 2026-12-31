// Single scattering inside mist only. Coordinates are those of the three
// existing GLB lenses in metres, before the sprung chassis transform.
export const mistLighting = `
  uniform mat4 toSprung;
  uniform float pulse;

  float mistSource(vec3 ray, vec3 toEye) {
    float depth = -ray.z;
    float cone = .137 + .46 * max(depth, 0.);
    float radial = dot(ray.xy, ray.xy) / (cone * cone);
    float distance2 = dot(ray, ray);
    // Relative Henyey-Greenstein phase (g = .5), normalized to one on axis.
    // Use the angle at the droplet, not the camera angle at the car.
    float mu = clamp(dot(ray, toEye) * inversesqrt(max(distance2, .0001)), -1., 1.);
    float ratio = .25 / (1.25 - mu);
    float phase = .08 + .92 * ratio * sqrt(ratio);
    return smoothstep(-.055, .08, depth) * phase /
      ((1. + radial) * (1. + radial) * (.27 + 4.8 * distance2));
  }

  float scatteredRed(vec3 point, vec3 viewRay) {
    vec3 p = (toSprung * vec4(point, 1.)).xyz;
    vec3 eye = mat3(toSprung) * normalize(viewRay);
    vec3 wing = p - vec3(.559, .859, -2.45);
    return pulse * (mistSource(p - vec3(0., .3915, -2.445), eye)
       + .73 * (mistSource(wing, eye) + mistSource(wing + vec3(1.118, 0., 0.), eye)));
  }
`;
