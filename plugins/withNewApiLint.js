// Expo config plugin: Android Lint fails the build on a call that needs a newer Android than minSdk (24).
// Needed because `expo prebuild --clean` regenerates android/ on every CI run. Only NewApi is checked: it is the one
// that crashes Android 7 to 10 phones, and every other lint category would turn a green build red for reasons that
// have nothing to do with old phones. InlinedApi is left out on purpose: it flags constants such as
// POST_NOTIFICATIONS or the AV1 profile ids, which the compiler copies in as plain numbers and strings, and every
// use here is already gated on the SDK level at run time. The engine module has the same settings in
// its own build.gradle (it is committed, so no plugin is needed there); the Expo and React Native modules in
// node_modules are not ours to fix and are not linted.
const MARKER = 'maglev-newapi-lint';
const CHECKS = ['NewApi'];

const lintBlock = () => `
    // ${MARKER}
    lint {
        checkOnly ${CHECKS.map((c) => `"${c}"`).join(', ')}
        fatal ${CHECKS.map((c) => `"${c}"`).join(', ')}
        abortOnError true
        checkDependencies false
        // Resolved from android/, where Gradle runs (prebuild regenerates it, plugins/ stays).
        lintConfig = file("$rootDir/../plugins/newapi-lint.xml")
        // "stdout" prints the findings in the CI log; the html report is what the CI step uploads.
        textReport true
        textOutput file("stdout")
        htmlReport true
        xmlReport false
    }
`;

/** Pure transform: add the lint block inside android {} of app/build.gradle. Idempotent. */
function applyNewApiLint(src) {
  if (src.includes(MARKER)) return src;
  const m = /^android\s*\{[^\n]*\n/m.exec(src);
  if (!m) throw new Error('withNewApiLint: could not find `android {` block in app/build.gradle');
  const at = m.index + m[0].length;
  return src.slice(0, at) + lintBlock() + src.slice(at);
}

function withNewApiLint(config) {
  const { withAppBuildGradle } = require('expo/config-plugins');
  return withAppBuildGradle(config, (c) => {
    c.modResults.contents = applyNewApiLint(c.modResults.contents);
    return c;
  });
}

module.exports = withNewApiLint;
module.exports.applyNewApiLint = applyNewApiLint;
module.exports.CHECKS = CHECKS;
