# Local object history

In the editor’s scene chat, use **restore #12** / **верни красную машину** to
recover a deleted object, or **undo the last edit to #12** /
**отмени последнее изменение красной машины** to undo just that live object's
last committed change. The latter does not undo later edits to other objects.
A batch counts as one change. Ordinary scene Undo and Redo remain available.

Both commands match by object ID or words in the object's name, kind, role, or
model's catalog labels, aliases, tags and import filename (basename only).
Simple Russian grammatical cases are supported; unrecognized names need the
exact label or ID. All search terms must match the same object. Multiple matches
produce a choice of IDs, never a guessed edit. Avoid a bare “it” unless there
is only one candidate. For undoing a rename, use the object's **current** name
or ID. Transforming a string into a name is not semantic image recognition.

A preview contains an ID and label, not a reconstruction, script or asset
payload. Applying it checks the current scene/revision plus the normal object,
parent, asset and component constraints. When applying the local snapshot would
change script contents, even Auto waits for confirmation. A targeted edit is
itself a committed change: use the scene Undo stack to travel backwards through
multiple edits, rather than repeatedly undoing the same object edit.

History is **local to the open scene** and is not saved with the project or
sent to a model. Eligible previous edits reuse the existing 40 scene Undo
checkpoints and stop at creation/deletion. Deleted-object snapshots are capped
at 32 objects/512 KiB per scene; a missing/evicted entry is an explicit miss.
Restoring a deleted parent does not implicitly modify surviving children.

External MCP clients can call `history_query({revision,prompt})` to preview a candidate. It returns names, IDs, operation and review requirement only; it cannot apply a historical snapshot. To apply, use the built-in scene agent with the same explicit command.
