# Contributing

If you want to dive into the details, please see the [contract](./contract.md)
that defines the contributor role in this project. If you're comfortable with
a top-level summary, you can start here first.

Our workflow is basically [GitHub Flow][github-flow] with specific roles:

- **Contributor:** Write patches that reduce the number of problems.
- **Maintainers:** Merge patches that reduce the number of problems.

If you have an issue, it's best to open an issue to describe the problem and
discuss solutions, but don't worry if you've already skipped that step. The
[reporting template](./REPORTING.md) lists what helps to understand and fix it.

Assuming you already have a [developer install](./install.md) you should be
able to start editing source code. There are a few useful commands you should
know about:

- **`./install.sh`**: Ensure that everything is in place (the packages ship in `src/base`; the installer only links them and, if you want AI, installs its stack).
- **`./oasis.sh test`**: Ensure that all automated tests pass. It runs them in a test directory of its own and never touches your `~/.ssb`; from `test/`, `ssb_path=<an empty scratch dir> node run.js mods/<module>` runs one module's suite.

Please run the test suite before writing a commit, because if there are errors then
maintainers won't be able to merge your patch. Please ask for help if the tests
are giving you any trouble.

## Sharing code inside Oasis

The Developer module (`/dev`) opens on TREE: the stable versions of Oasis and,
hanging from each one, the branches of the inhabitants. A branch is named after
the stable version it starts from and the name its author gave it
(`1.4.6-night-skin`, in lowercase letters, digits and hyphens); with no name it
carries the author's (`1.4.6-alice`). An inhabitant can keep several branches
on the same version.

Entering a branch shows its code: the one of `main` with the changes of the
branch on top, under FILES, MODULES, TRANSLATIONS, STYLES and, where the code
carries its tests, TESTS. The `main`
branch of each version (`1.4.6-main`) is the stable code; the one of your
version shows the code this node runs. **Download code**, at the root of FILES, gives
that code as a zip to work on it outside Oasis.

A branch is made of steps: each file you change is one. Nothing but Oasis is
needed to make them:

- **Edit Branch**, on any file, lets you choose the branch and either edit
  the file right there or upload it whole, as you want it to be. It also deletes
  the file from the branch. Saving the same file again makes a new version of
  that step.
- **New file in my branch**, on any folder, adds a file.
- **Upload files to my branch**, at the root of FILES, takes several whole files
  at once and puts each one in its place by its name; those whose name is
  repeated in the code, or new, are uploaded from their folder.

CHANGES, inside a branch, lists its steps with the lines each one adds and
removes; your own node works those lines out against its `main` code. Oasis
also makes the patch: **Download patch** gives the whole branch, or one step,
in the format of `git diff`, ready for `git apply`.

If you already have a patch made with `git diff`, upload it in COMMUNITY: it
becomes one more step of your branch. A patch cannot rename files, and one that
does not fit the code of the branch is marked.

A patch can answer a report or a task: open it and use **Upload Patch** there,
and both will link to each other. From a patch you can also open a report or
create a task about it. DeveloperBot tells each side in the inbox.

A branch starts as PROPOSED. Other inhabitants read it and verify it; with
enough verifications (`dev.minVerifications` in `oasis-config.json`) it becomes
VERIFIED. On each node only the verifications from inhabitants its owner
follows count, and never those from muted or blocked ones, so a branch can be
VERIFIED for you and still PROPOSED for someone else. A verification stands for the exact state of the branch you had
on screen: if the branch changes before you press the button, nothing is
verified or applied. When its
author adds, changes or deletes a step, the branch is PROPOSED again. To change
a step, open it and use **New version**: the new one takes its place in the
branch. The author can also delete the whole branch from its page. RULES, in the
same module, lists the steps to make a branch.

On a phone the module only shows: it reads branches, their steps and their
comments, but does not make, verify, apply or delete them.

**Apply on this node**, in CHANGES, writes the files of a branch over the code
of your node and restarts Oasis with it. It is offered for VERIFIED branches and
for your own. Oasis keeps a copy of every file it touches, and **Back to
main** puts them back. Only one branch can be applied at a time, and updating
Oasis from Settings goes back to `main` first. If Oasis does not start with a
branch, the next start goes back to `main` by itself, and so does
`sh oasis.sh --main`.

New versions of `main` keep arriving the usual way. When one is available, TREE
shows it with the way to update. After updating, a branch whose changes are
already in the code of your node is marked INCLUDED.

Until someone applies it, a branch is not part of the code that Oasis runs. A
step can only touch the files that the Developer module shows, except the
launch scripts and `src/server/package.json`, and has to be text: a file can
weigh up to 2 MB, and a patch up to 512 KB and touch up to 50 files. Invisible
and text-direction characters are shown marked in the code and in the changes.

[github-flow]: https://guides.github.com/introduction/flow/
