# Mosslight Post / Мшистая застава

Open **samples/MosslightPost.tersivo** in Tersivo 0.0.11 or later and press **Play**. This editable, hand-authored RPG is included to demonstrate what the runtime can do. It was not generated in a live model session. Everything is embedded; it needs no provider, account or network.

You are a lantern keeper. The amber signal prism lies at the west end of the stone path (left from your starting view). Walk close enough to collect it. Return to the brass relay at the east end and press **E** or **Interact**. The wisp tracks the keeper and drains vitality on contact. Give it space, or press E twice at close range to disperse it. Handing in the prism wins; running out of vitality loses. **R** restarts in the exported game; in the editor choose **Stop → Play**.

- Move: **WASD**; turn/look: **arrow keys**; run: **Shift**; jump: **Space**.
- Toggle the first-person / shoulder camera with **V**. The keeper has four original motion clips: idle, walk, run, jump.
- The **Prism receiver** sphere above the relay has a small TypeScript behavior: it reads the bag, emits a single observable beaconLit event, and pulses when you carry the prism. Inspect or change the script yourself.
- Open **Field journal** to pause and read the objective. Vitality, bag, objective, journal and interact controls use the editable project UI.
- In the editor, select **Bramble wisp** (#5) and inspect its gameplay settings, or target it in agent chat to request a change. The prism (#3) and signal post (#4) use the same inventory key, `prism`. A project edit can change the level; Play itself does not write runtime progress back to the edit scene.
- **Export → HTML5** yields an offline folder. Open its `index.html`. The shipped tests use real controller input, not a forced victory flag.

**По-русски:** открой **MosslightPost.tersivo** и нажми **Играть**. Найди янтарную призму слева на тропе, вернись к фонарю справа и нажми **E**. При касании дух отнимает здоровье. Его можно обойти или дважды нажать **E** вблизи. **V** меняет камеру; **Shift** включает бег. В экспортированной игре нажми **R**, чтобы начать заново.

## Credits and reproducibility

The project uses the existing MIT World Kit / Field Kit scenery and three original MIT models: the courier, bramble wisp and signal prism. `node tools/make-mosslight-sample.cjs` regenerates the same sample from the local bundled art. No downloaded meshes, fonts, textures, music, or secrets.
