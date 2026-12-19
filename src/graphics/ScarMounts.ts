type Point = readonly [number, number, number];
export type ScarMount = {
  readonly part: 'left' | 'right' | 'tail';
  readonly position: Point;
  readonly normal: Point;
  readonly radius: number;
};

// Local metres: X, surface Y, Z, dY/dX, dY/dZ and usable radius. Sampled
// on fixed upper panels, clear of nacelles, glazing and hinged controls.
type Sample = readonly [number, number, number, number, number, number];
function mirrored(wing: readonly Sample[], tail: Sample): readonly ScarMount[] {
  const mounts: ScarMount[] = [];
  function place([x,y,z,dx,dz,radius]:Sample, side:number, part:ScarMount['part']) {
    const n = 1/Math.hypot(dx,1,dz);
    const normal:Point = [-side*dx*n,n,-dz*n];
    // Three millimetres of clearance for the triangulated skin. The caller
    // can place a flat patch here directly, with local +Z along the normal.
    const position:Point = [side*x+.003*normal[0], y+.003*n, z+.003*normal[2]];
    mounts.push({part,position,normal,radius});
  }
  for (const sample of wing) {
    place(sample,-1,'left');
    place(sample,1,'right');
  }
  place(tail,-1,'tail');
  place(tail,1,'tail');
  return mounts;
}

const mounts = {
  catalina: mirrored([
    [5.68,3.72981,-1.32,0,-.05611,.34],
    [8.43,3.62454,-.51,-.00650,-.15422,.34],
    [11.60,3.66227,-1.17,-.01405,-.02876,.31],
  ], [2.35,3.502,7.61,0,0,.30]),
  mitchell: mirrored([
    [5.38,.79730,-.27,-.03956,.02421,.28],
    [9.05,.65373,.26,-.04325,.00105,.21],
  ], [2.10,.88979,6.60,-.00802,.00077,.20]),
  mustang: mirrored([
    [1.82,.07724,-.42,.06627,-.01223,.23],
    [4.27,.24017,-.68,.06678,.01909,.19],
  ], [1.08,.50555,4.44,-.00343,-.02152,.14]),
  spitfire: mirrored([
    [1.63,.10428,-.64,.07198,-.00835,.22],
    [3.85,.23462,-.29,.05168,-.05744,.19],
  ], [.96,.48266,4.13,-.01337,-.01179,.13]),
  zero: mirrored([
    [1.89,.07439,-.35,.06429,-.04476,.22],
    [4.25,.22728,-.54,.06139,.01994,.18],
  ], [1.05,.48063,4.17,-.01426,-.02923,.13]),
  cessna: mirrored([
    [1.58,1.43933,.12,.02079,-.03512,.21],
    [4.25,1.47045,-.01,.00588,.03113,.17],
  ], [.98,.48961,4.18,-.00739,-.03415,.14]),
  corsair: mirrored([
    [2.68,-.28591,-.66,.18568,-.01881,.24],
    [4.92,.12019,-.38,.18568,-.03067,.20],
  ], [1.21,.51925,4.71,-.01256,-.01857,.16]),
};

/** Reuse the sampled placements on every hit, respawn and replay. */
export function scarMounts(model:string): readonly ScarMount[] {
  return Object.hasOwn(mounts,model) ? mounts[model as keyof typeof mounts] : mounts.catalina;
}
