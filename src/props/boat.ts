/**
 * The boats the angler stands on, at anchor.
 *
 * - 'raft': the raft of Raft Simulation, rebuilt as one light shape (`raft.ts`).
 * - 'sloop': the 8.4 m sailing boat of Sandcastle Cays, as it is in that game
 *   (`sloopModel.ts`), lying at anchor with the mainsail furled on the boom
 *   and the jib rolled up. The angler stands on the stern deck and fishes
 *   over the starboard quarter.
 * - 'catamaran': not brought over yet; the sloop stands in for it.
 *
 * The sloop lies across the picture with her bow to the left (-X), head to a
 * wind from the left; the flags of both boats stream to the right.
 * Boat space: metres, y up, the water at y = 0.
 */
import * as THREE from 'three';
import type { BoatId } from '../game/tackle';
import { Flag } from './build';
import { RAFT_DECK_Y, buildRaft } from './raft';
import { createSloop } from './sloopModel';

export interface Boat {
  readonly group: THREE.Group; // at rest its waterline is at y = 0; the game moves and rocks the group
  /** Where the angler's feet go, in the boat's own space, placed so the angler can fish over the -Z side or end. */
  readonly stand: THREE.Vector3;
  update(dt: number): void; // flags, loose ropes, anything that moves by itself
}

function raftBoat(): Boat {
  const raft = buildRaft();
  return {
    group: raft.group,
    // a little behind the middle, so there is deck in front of him in the picture; the mast is ahead on his left,
    // the crate ahead on his right
    stand: new THREE.Vector3(0.15, RAFT_DECK_Y, 0.45),
    update: (dt) => raft.update(dt),
  };
}

function sloopBoat(): Boat {
  const sloop = createSloop();
  const group = new THREE.Group();
  group.name = 'boat:sloop';
  // Turned about, so the bow points left (-X) and the right-hand (starboard) side of the boat faces out to -Z.
  sloop.group.rotation.y = Math.PI;
  group.add(sloop.group);
  const rig = sloop.rig;
  rig.setSail(0); // main furled under its cover, jib rolled up
  rig.setBoom(0);
  rig.setRudder(0);
  rig.setAnchored(true); // the anchor line runs from the bow into the water
  rig.setLights('anchor', 0);
  rig.setRodStowed(false); // the rod is in the angler's hands, not in its holder
  rig.setTrap(false);
  rig.setAwning(0, false);
  rig.setHatch(0);

  // A pennant flying from the starboard shroud (new: the Sandcastle Cays boat has an ensign at the stern, but it
  // does not move; this one waves). The shroud runs from
  // the deck edge (y 0.9, z 1.24) up to the spreader tip (y 6.5, z 0.79); the pennant is tied on at y = 3.6.
  const fy = 3.6;
  const flag = new Flag(0.55, 0.3, 0xc8322c, 0xf4f1e8, true);
  flag.mesh.position.set(1.0, fy, 1.24 + ((0.79 - 1.24) * (fy - 0.9)) / (6.5 - 0.9));
  flag.mesh.rotation.y = Math.PI; // streaming aft, the boat lying head to wind
  sloop.group.add(flag.mesh);

  // On the stern deck, behind the cockpit and clear of the boom, facing out over the starboard quarter.
  // (Anywhere further forward, the mast, the boom or the rolled-up jib comes between the game camera and the cast.)
  const lx = -3.97;
  const lz = 0.42;
  const stand = new THREE.Vector3(-lx, sloop.deck.heightAt(lx, lz) ?? 0.88, -lz);
  let time = 0;
  return {
    group,
    stand,
    update(dt) {
      time += dt;
      flag.update(dt);
      rig.setMotor(0, time); // keeps the outboard tilted up out of the water
    },
  };
}

/** A boat to stand on. 'catamaran' is the sloop for now. */
export function createBoat(id: Exclude<BoatId, 'shore'>): Boat {
  return id === 'raft' ? raftBoat() : sloopBoat();
}
