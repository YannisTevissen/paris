import * as THREE from "./vendor/three.module.js";
import { STICK } from "./cockpit.js";
import { basis, bones, curl, reach, turn } from "./limbs.js";
const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;
const TILT = 0.35; // How far the stick leans when pushed home, radians.
const PALM = new THREE.Vector3(0, -0.03, 0.078); // From the wrist to the hollow of the hand.

// Brings the scanned rider to life in the seat. RidePose decides what the body
// does (`joints` and `act`); this lays it on the skeleton: a spine that bends
// along its length, a hand over the joystick and one in the lap, feet that
// stay on the plate.
export function seatRider(seat, body, control, joints) {
  const map = bones(body),
    { stick } = control;
  seat.updateMatrixWorld(true);
  const frame = new THREE.Quaternion(),
    parent = new THREE.Quaternion(),
    q = new THREE.Quaternion(),
    p = new THREE.Quaternion(),
    e = new THREE.Euler(),
    v = new THREE.Vector3(),
    w = new THREE.Vector3();
  seat.getWorldQuaternion(frame);
  const local = (o) => seat.worldToLocal(o.getWorldPosition(new THREE.Vector3()));
  // Orientation of a bone in the seat's frame.
  const held = (o) => frame.clone().invert().multiply(o.getWorldQuaternion(new THREE.Quaternion()));

  // Turn a bone about the seat's axes, on top of its resting pose.
  const lay = (bone, rest, x, y, z) => {
    bone.quaternion.copy(rest);
    bone.parent.getWorldQuaternion(parent);
    q.setFromEuler(e.set(x, y, z)).premultiply(frame).multiply(p.copy(frame).invert());
    q.premultiply(p.copy(parent).invert()).multiply(parent);
    bone.quaternion.premultiply(q);
    bone.updateMatrixWorld(true);
  };
  const part = (name) => ({ bone: map.get(name), rest: map.get(name).quaternion.clone() });
  // The bend is shared out along the back instead of folding at one point.
  const chain = [
    [part("Spine"), joints.spine, 0.3],
    [part("Spine1"), joints.spine, 0.4],
    [part("Spine2"), joints.spine, 0.3],
    [part("Neck"), joints.neck, 1],
    [part("Head"), joints.head, 1],
  ];

  const arms = ["L", "R"].map((k) => {
    const s = k === "L" ? 1 : -1,
      [upper, fore, hand] = ["UpperArm", "Forearm", "Hand"].map((n) => map.get(k + " " + n));
    const fingers = [...map].filter(([n]) => n.startsWith(k + " Finger")).map(([n, bone]) => ({ bone, side: (n.match(/\d/)[0] - 2.5) / 1.5 }));
    // The right hand hangs over the stick between almost flat and well bent;
    // the left lies loose and can close to a fist.
    curl(map, k, s < 0 ? 0.3 : 0.42);
    for (const f of fingers) f.open = f.bone.quaternion.clone();
    curl(map, k, s < 0 ? 0.7 : 1.05);
    for (const f of fingers) {
      f.shut = f.bone.quaternion.clone();
      f.bone.quaternion.copy(f.open);
    }
    seat.updateMatrixWorld(true);
    const at = (n) => map.get(k + " " + n).getWorldPosition(new THREE.Vector3());
    const now = basis(at("Finger1").sub(at("Finger4")), at("Finger2").sub(at("Hand"))),
      want = (s < 0
        ? basis(new THREE.Vector3(1, 0.02, 0.05), new THREE.Vector3(-0.04, -0.1, 1))
        : basis(new THREE.Vector3(-0.6, 0.5, -0.5), new THREE.Vector3(-0.62, -0.3, 0.72))
      ).premultiply(frame);
    const placed = want.multiply(now.invert()).multiply(hand.getWorldQuaternion(new THREE.Quaternion()));
    return {
      s,
      upper,
      fore,
      hand,
      fingers,
      shoulder: part(k + " Clavicle"),
      rest: [upper.quaternion.clone(), fore.quaternion.clone(), hand.quaternion.clone()],
      twist: -s * 0.6,
      grip: frame.clone().invert().multiply(placed),
      at: new THREE.Vector3(0.112, 0.735, 0.205),
    };
  });
  const legs = ["L", "R"].map((k) => {
    const [thigh, calf, foot] = ["Thigh", "Calf", "Foot"].map((n) => map.get(k + " " + n));
    return {
      s: k === "L" ? 1 : -1,
      thigh,
      calf,
      foot,
      rest: [thigh.quaternion.clone(), calf.quaternion.clone()],
      at: local(foot),
      knee: local(calf),
      hold: held(foot),
    };
  });
  const express = face(map, frame);
  const target = new THREE.Vector3(),
    pole = new THREE.Vector3(),
    raised = new THREE.Vector3(),
    knob = new THREE.Vector3(),
    wrist = new THREE.Quaternion(),
    lean = { x: 0, z: 0 };

  function arm(a, act) {
    lay(a.shoulder.bone, a.shoulder.rest, 0, 0, a.s * clamp(act.shrug * 0.7 + act.breath * 0.012, -0.12, 0.28));
    a.upper.quaternion.copy(a.rest[0]);
    a.fore.quaternion.copy(a.rest[1]);
    a.upper.updateMatrixWorld(true);
    const drives = a.s < 0,
      up = drives ? 0 : act.cheer;
    if (drives) {
      // The palm rides on the knob. The wrist turns and dips with the stick
      // while the arm stays on its pad.
      wrist.setFromEuler(e.set(lean.z * 0.2, lean.x * 0.24, -lean.x * 0.16));
      stick.localToWorld(knob.set(0, STICK, 0));
      seat.worldToLocal(target.copy(knob)).sub(v.copy(PALM).applyQuaternion(wrist));
    } else {
      wrist.identity();
      // A fist in the air, drawn down twice while it is up.
      target.copy(a.at);
      target.y += act.lift;
      raised.set(0.33, 1.52 + act.pump * 0.045, 0.16);
      target.lerp(raised, up);
      target.z += Math.sin(up * Math.PI) * 0.16;
    }
    seat.localToWorld(target);
    // Elbows open as the shoulders take a hit or brace for one.
    pole.set(a.s * lerp((drives ? 0.02 : 0.6) + act.brace * 0.3 + act.shrug, 0.9, up), lerp(-0.7, -0.5, up), lerp(-0.75, 0.1, up)).applyQuaternion(frame);
    reach(a.upper, a.fore, a.hand, target, pole);
    v.subVectors(a.hand.getWorldPosition(v), a.fore.getWorldPosition(w)).normalize();
    turn(a.fore, q.setFromAxisAngle(v, a.twist * (1 - up)));
    a.hand.parent.getWorldQuaternion(parent);
    a.hand.quaternion.copy(parent.invert()).multiply(q.copy(frame).multiply(wrist).multiply(a.grip));
    if (drives) {
      // Fingers stretch to push, bend to pull, and lead into a turn.
      for (const f of a.fingers)
        f.bone.quaternion.slerpQuaternions(f.open, f.shut, clamp(0.5 - lean.z * 0.42 + lean.x * f.side * 0.3, 0, 1));
    } else if (up > 0) {
      a.hand.quaternion.slerp(a.rest[2], smoothstep(up, 0, 0.6));
      for (const f of a.fingers) f.bone.quaternion.slerpQuaternions(f.open, f.shut, smoothstep(up, 0, 0.5));
    } else if (a.raised) for (const f of a.fingers) f.bone.quaternion.copy(f.open);
    a.raised = up > 0;
    a.hand.updateMatrixWorld(true);
  }
  function leg(l, act) {
    l.thigh.quaternion.copy(l.rest[0]);
    l.calf.quaternion.copy(l.rest[1]);
    l.thigh.updateMatrixWorld(true);
    // Weightless feet lift a little off the plate, never far.
    target.copy(l.at);
    target.y += act.air * (0.014 + 0.006 * l.s) * (1 - act.brace);
    target.z -= act.air * 0.012;
    seat.localToWorld(target);
    pole.copy(l.knee);
    pole.x += l.s * (0.02 + act.brace * 0.05 - act.shrug * 0.05);
    pole.y += 0.4;
    seat.localToWorld(pole).sub(l.thigh.getWorldPosition(v));
    reach(l.thigh, l.calf, l.foot, target, pole);
    l.foot.parent.getWorldQuaternion(parent);
    l.foot.quaternion.copy(parent.invert()).multiply(q.copy(frame).multiply(l.hold));
    l.foot.updateMatrixWorld(true);
  }

  return (act, dt, wind) => {
    const k = 1 - Math.exp(-dt * 16);
    lean.x += (clamp(act.stickX, -1.05, 1.05) - lean.x) * k;
    lean.z += (clamp(act.stickZ, -1.05, 1.05) - lean.z) * k;
    seat.updateMatrixWorld(true);
    seat.getWorldQuaternion(frame);
    for (const [{ bone, rest }, joint, share] of chain)
      lay(bone, rest, joint.rotation.x * share, joint.rotation.y * share, joint.rotation.z * share);
    stick.rotation.set(lean.z * TILT, 0, -lean.x * TILT);
    stick.updateMatrixWorld(true);
    control.show(act, dt);
    for (const a of arms) arm(a, act);
    for (const l of legs) leg(l, act);
    express(act, dt, wind);
  };
}

// The face: eyes that lead the head, lids, brows and a smile. Its bones slide
// rather than turn, so each move is a small offset in the head's own frame.
function face(map, frame) {
  const head = map.get("Head"),
    back = head.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(frame),
    unit = 1 / head.getWorldScale(new THREE.Vector3()).x,
    rows = [];
  // Metres to the wearer's left, up and forward, per expression.
  const move = (name, moves) => {
    const bone = map.get(name);
    if (!bone) return;
    const row = { bone, rest: bone.position.clone(), moves: {} };
    for (const [k, [x, y, z]] of Object.entries(moves)) row.moves[k] = new THREE.Vector3(x, y, z).applyQuaternion(back).multiplyScalar(unit);
    rows.push(row);
  };
  for (const [k, s] of [["L", 1], ["R", -1]]) {
    move(k + "EyeBlinkTop", { blink: [0, -0.0125, 0.0035], smile: [0, -0.0012, 0] });
    move(k + "EyeBlinkBottom", { blink: [0, 0.0022, 0.0008], smile: [0, 0.0035, 0.0006] });
    move(k + "MouthCorner", { smile: [s * 0.0065, 0.0075, -0.0035], effort: [s * 0.003, -0.002, 0] });
    move(k + "MouthBottom", { smile: [s * 0.003, 0.0015, -0.001] });
    move(k + "Cheek", { smile: [s * 0.002, 0.0055, 0.003] });
    move(k + "Upperlip", { smile: [s * 0.0015, 0.0022, -0.0005] });
    move(k + "OuterEyebrow", { smile: [0, 0.002, 0], effort: [0, -0.002, 0.0005], blink: [0, -0.0008, 0] });
    move(k + "InnerEyebrow", { effort: [-s * 0.002, -0.0035, 0.0008], blink: [0, -0.0006, 0] });
  }
  move("MBottomLip", { smile: [0, -0.0022, -0.001] });
  const eyes = ["LEye", "REye"].map((n) => map.get(n)).filter(Boolean).map((bone) => ({ bone, rest: bone.quaternion.clone() }));
  const axis = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(back);
  const sideways = axis(0, 1, 0),
    upward = axis(1, 0, 0),
    q = new THREE.Quaternion();
  const mood = { blink: 0, smile: 0, effort: 0 };
  let next = 2,
    lid = 0,
    yaw = 0,
    pitch = 0;
  return (act, dt, wind) => {
    // A blink every few seconds, sometimes two, and with most large glances.
    next -= dt;
    const jump = Math.abs(act.gazeYaw - yaw);
    if (next < 0 || (jump > 0.35 && lid <= 0 && Math.random() < 0.5)) {
      lid = 0.2;
      next = Math.random() < 0.16 ? 0.28 : 1.8 + Math.random() * 4.2;
    }
    lid = Math.max(0, lid - dt);
    const shut = smoothstep(0.2 - lid, 0, 0.06) * smoothstep(lid, 0, 0.12);
    const squint = clamp(wind * 0.012, 0, 0.2) + act.brace * 0.2;
    mood.blink = Math.max(shut, squint);
    mood.smile = act.smile;
    mood.effort = damp(mood.effort, Math.max(act.brace, 0) * (1 - act.smile * 0.6), 9, dt);
    // Eyes jump, they do not glide.
    yaw = damp(yaw, act.gazeYaw, 38, dt);
    pitch = damp(pitch, act.gazePitch, 38, dt);
    for (const { bone, rest, moves } of rows) {
      bone.position.copy(rest);
      for (const k in moves) bone.position.addScaledVector(moves[k], mood[k]);
    }
    for (const { bone, rest } of eyes)
      bone.quaternion.copy(rest).premultiply(q.setFromAxisAngle(sideways, yaw)).premultiply(q.setFromAxisAngle(upward, pitch));
  };
}
