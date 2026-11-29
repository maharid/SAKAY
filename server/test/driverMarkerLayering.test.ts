// The Driver map's pins: the driver's own pin is always drawn in front of the Pickup and the Destination, and where it would HIDE one of them (the driver is at the
// pickup) that place's stem is drawn longer so its circle shows above the driver. Only the drawing changes: the tip of the stem stays the real coordinate.
//   run:  cd server && npx tsx --test test/*.test.ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

// mapMarkers.ts imports an image (the tricycle icon); this runner cannot read one, so the image import is answered with a plain string before the module loads
const nodeRequire = createRequire(import.meta.url) as NodeJS.Require & { extensions: Record<string, (m: { exports: unknown }) => void> };
nodeRequire.extensions['.webp'] = (m) => { m.exports = 'icon.webp'; };
const markers = nodeRequire('../../packages/shared/src/utils/mapMarkers') as typeof import('../../packages/shared/src/utils/mapMarkers');
const {
  placeIconSpec,
  placeLiftPx,
  ownPinSpec,
  OWN_MARKER_Z_OFFSET,
  OWN_PIN_FOOTPRINT,
  PICKUP_MARKER_Z_OFFSET,
  DESTINATION_MARKER_Z_OFFSET,
  MAX_PLACE_LIFT,
  PLACE_LIFT_STEP,
} = markers;

const CIRCLE = placeIconSpec('pickup', false).size[0]; // the width of a place's circle
const BASE_HEIGHT = placeIconSpec('pickup', false).size[1];
const STEM_TO_CIRCLE_BOTTOM = 16; // the circle ends this far above the tip (PLACE_STEM)

/** The screen rectangle the own pin covers, from its tip */
const ownRect = (tip: { x: number; y: number }) => ({ left: tip.x - OWN_PIN_FOOTPRINT.halfWidth, right: tip.x + OWN_PIN_FOOTPRINT.halfWidth, top: tip.y - OWN_PIN_FOOTPRINT.above, bottom: tip.y });
/** The screen rectangle of a place's circle, from its tip, with its stem lengthened by `lift` */
const circleRect = (tip: { x: number; y: number }, width: number, lift: number) => ({ left: tip.x - width / 2, right: tip.x + width / 2, top: tip.y - BASE_HEIGHT - lift, bottom: tip.y - STEM_TO_CIRCLE_BOTTOM - lift });
const intersects = (a: ReturnType<typeof ownRect>, b: ReturnType<typeof ownRect>) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

describe('the driver pin is in front of the places', () => {
  it('has a z-offset above both places however far apart they are on the screen (Leaflet adds the pixel row)', () => {
    assert.ok(OWN_MARKER_Z_OFFSET > DESTINATION_MARKER_Z_OFFSET && OWN_MARKER_Z_OFFSET > PICKUP_MARKER_Z_OFFSET);
    // a map is a phone screen tall, and a panned layer's rows reach a few thousand: whatever the rows, the own pin wins
    for (const ownY of [-4000, -300, 0, 450, 3000]) {
      for (const placeY of [-4000, -300, 0, 450, 3000]) {
        assert.ok(ownY + OWN_MARKER_Z_OFFSET > placeY + DESTINATION_MARKER_Z_OFFSET, `own ${ownY} vs destination ${placeY}`);
        assert.ok(ownY + OWN_MARKER_Z_OFFSET > placeY + PICKUP_MARKER_Z_OFFSET, `own ${ownY} vs pickup ${placeY}`);
      }
    }
  });
});

describe('placeLiftPx: the stem grows only where the driver would hide the circle', () => {
  const place = { x: 200, y: 400 };

  it('is 0 when there is no driver pin, or nothing usable to measure', () => {
    assert.equal(placeLiftPx(null, place, CIRCLE), 0);
    assert.equal(placeLiftPx(undefined, place, CIRCLE), 0);
    assert.equal(placeLiftPx({ x: Number.NaN, y: 100 }, place, CIRCLE), 0);
    assert.equal(placeLiftPx({ x: 200, y: 400 }, { x: 200, y: Number.POSITIVE_INFINITY }, CIRCLE), 0);
    assert.equal(placeLiftPx({ x: 200, y: 400 }, place, Number.NaN), 0);
  });

  it('lifts the circle clear when the driver stands exactly on the place', () => {
    const lift = placeLiftPx({ ...place }, place, CIRCLE);
    assert.ok(lift > 0, 'the driver pin covers the circle, so it rises');
    assert.equal(lift % PLACE_LIFT_STEP, 0, 'in whole steps, so the icon is not rebuilt at every pixel');
    assert.ok(!intersects(ownRect(place), circleRect(place, CIRCLE, lift)), 'the lifted circle is above the driver pin');
  });

  it('does nothing when the driver is far from the place, on any side', () => {
    for (const [dx, dy] of [[0, 200], [0, -200], [200, 0], [-200, 0], [150, 150]]) {
      assert.equal(placeLiftPx({ x: place.x + dx, y: place.y + dy }, place, CIRCLE), 0, `offset ${dx},${dy}`);
    }
  });

  it('does nothing when the driver is beside the place (no sideways overlap)', () => {
    const edge = OWN_PIN_FOOTPRINT.halfWidth + CIRCLE / 2;
    assert.equal(placeLiftPx({ x: place.x + edge, y: place.y }, place, CIRCLE), 0, 'touching only');
    assert.equal(placeLiftPx({ x: place.x - edge - 1, y: place.y }, place, CIRCLE), 0);
    assert.ok(placeLiftPx({ x: place.x + edge - 1, y: place.y }, place, CIRCLE) > 0, 'one pixel into the overlap');
  });

  it('gives a small lift when the driver only just covers the circle from below, and a bigger one when it stands on the tip', () => {
    const justBelow = placeLiftPx({ x: place.x, y: place.y + 30 }, place, CIRCLE);
    const onTip = placeLiftPx({ ...place }, place, CIRCLE);
    assert.ok(justBelow > 0 && justBelow < onTip, `${justBelow} < ${onTip}`);
  });

  it('covers a driver just north of the place (its circle sits on the place\'s circle) up to the cap', () => {
    const lift = placeLiftPx({ x: place.x, y: place.y - 20 }, place, CIRCLE);
    assert.ok(lift > 0 && lift <= MAX_PLACE_LIFT);
    assert.ok(!intersects(ownRect({ x: place.x, y: place.y - 20 }), circleRect(place, CIRCLE, lift)));
  });

  it('is wider for a label than for a circle', () => {
    const label = placeIconSpec('destination', true, 'Destination').size[0];
    assert.ok(label > CIRCLE);
    const dx = OWN_PIN_FOOTPRINT.halfWidth + CIRCLE / 2 + 5; // clear of a circle, still under a label
    assert.equal(placeLiftPx({ x: place.x + dx, y: place.y }, place, CIRCLE), 0);
    assert.ok(placeLiftPx({ x: place.x + dx, y: place.y }, place, label) > 0);
  });

  it('never hides the circle and never lifts more than it must or than the cap, over every offset on a grid', () => {
    let lifted = 0;
    for (let dx = -90; dx <= 90; dx += 3) {
      for (let dy = -120; dy <= 120; dy += 3) {
        const own = { x: place.x + dx, y: place.y + dy };
        const lift = placeLiftPx(own, place, CIRCLE);
        const covered = intersects(ownRect(own), circleRect(place, CIRCLE, 0));
        assert.ok(lift >= 0 && lift <= MAX_PLACE_LIFT && lift % PLACE_LIFT_STEP === 0, `lift ${lift} at ${dx},${dy}`);
        // whenever the driver would cover the circle, the lifted circle is clear of the driver pin
        if (covered) {
          assert.ok(lift > 0, `covered at ${dx},${dy} but not lifted`);
          assert.ok(!intersects(ownRect(own), circleRect(place, CIRCLE, lift)), `still covered at ${dx},${dy} after a lift of ${lift}`);
          lifted += 1;
        } else {
          // not covered now: the circle may be lifted only because it is within the margin kept around the pin, never by more than that margin allows
          assert.ok(lift <= MAX_PLACE_LIFT);
        }
      }
    }
    assert.ok(lifted > 100, 'the grid does cover the overlap region');
  });

  it('keeps the tip where it is: the lifted icon is anchored at its bottom, the same coordinate', () => {
    const plain = placeIconSpec('pickup', false, 'Pickup');
    const lifted = placeIconSpec('pickup', false, 'Pickup', 48);
    assert.equal(lifted.size[1], plain.size[1] + 48, 'only the stem grew');
    assert.equal(lifted.size[0], plain.size[0]);
    assert.deepEqual(lifted.anchor, [lifted.size[0] / 2, lifted.size[1]], 'the anchor stays the stem\'s tip');
    assert.ok(lifted.popupAnchor[1] < plain.popupAnchor[1], 'the popup opens above the raised circle');
    assert.ok(lifted.html.includes('>P</div>') && lifted.html.includes('sakay-pickup-marker'));
  });

  it('is unchanged for no lift, and ignores a lift that is not a positive number', () => {
    const plain = placeIconSpec('destination', false, 'Destination');
    for (const bad of [0, -10, Number.NaN, Number.POSITIVE_INFINITY * -1]) {
      assert.deepEqual(placeIconSpec('destination', false, 'Destination', bad), plain);
    }
  });
});

describe('two pins, the driver and a place, in the same spot', () => {
  it('the driver pin still has its tip at its own anchor (nothing about the driver pin moved)', () => {
    const spec = ownPinSpec({ face: 'tricycle', heading: true });
    assert.equal(spec.anchor[1], OWN_PIN_FOOTPRINT.above, 'the footprint above the tip matches the pin that is drawn');
    assert.equal(spec.size[0] / 2, OWN_PIN_FOOTPRINT.halfWidth, 'and so does half its width');
  });
});
