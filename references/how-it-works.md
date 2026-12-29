# How it works

1. **Plan** (`plan.js`): checked, completed, and shown to be one connected graph.
2. **Layout** (`layout.js`): tunnels become curves. Trails run through every tunnel and chamber. Floor heights are blended from the chambers and tunnels near each point, so there are no steps on a trail. Terraces climb away from it.
3. **Field** (`field.js`): one function says how much open room there is at any point. Chambers are domes and tunnels are tubes, joined smoothly. Layered noise adds mass, ridges, beds that stick out as ledges, and chiselled blocks. The trail corridor is carved after the noise, so rock can never close it.
4. **Placement** (`placement.js`): every item passes one gate: clear of the trail, clear of its neighbours. It reads the field, not the mesh, so every tier gets the same items.
5. **Mesh** (`mesher.js`): the field is sampled on a grid, skipping blocks that are plainly rock or air. Floating rock and closed pockets are removed. Surface nets wrap the grid in a mesh.
6. **Light** (`light.js`): each lamp, crystal, mushroom and skylight is traced to each point of the mesh, with soft shadows from the rock. A point stores four amounts (lamp, crystal, mushroom, sky) and two directions. A coarse 3D texture stores the light in the air, spread from cell to cell to stand in for bounced light.
7. **Shaders** (`shaders.js`): stored amounts times the mood's colours. That is why forty lamps cost the same as one and a mood can change in one frame. Rock is textured from three sides and blended by the normal, with detail at three sizes, so nothing stretches and there are no seams. Haze walks along each view ray through the 3D light texture.
8. **Space** (`space.js`): collision reads the same grid the mesh came from. What stops you is what you see.

## Changing it

- **A new mood**: add an entry with the same fields to `moods.js`. Colours are linear RGB.
- **A new item**: place it in `placement.js` with `put()`, build it in `props.js` on a `Soup`, call the builder in `shapeProps()` in `build.js`. Add it to `solidsOf()` if it should block a walker.
- **Rougher or calmer rock**: the numbers in `relief()` in `field.js`. If you raise them, raise `RELIEF` too, or blocks will be skipped that should not be.
