// Expo config plugin: Android Lint fails the build on a call that needs a newer Android than minSdk (24).
// Needed because `expo prebuild --clean` regenerates android/ on every CI run. Only NewApi is checked: it is the one
// that crashes Android 7 to 10 phones, and every other lint category would turn a green build red for reasons that
// have nothing to do with old phones. The settings apply only when Gradle runs with -PmaglevNewApiLint (the CI lint
// step): checkOnly also narrows lintVitalRelease, which assembleRelease runs, and the release build must keep
// checking Android's default fatal issues. InlinedApi is left out on purpose: it flags constants whose value the
// compiler copies in. Here that is CodecProbe's profile ids, which are only compared as ints, and
// FOREGROUND_SERVICE_TYPE_DATA_SYNC in DebridWaitWorker, which WorkManager ignores below Android 10. The engine
// module has the same settings in its own build.gradle (it is committed, so no plugin is needed there); the Expo and
// React Native modules in node_modules are not ours to fix and are not linted.
const MARKER = 'maglev-newapi-lint';
const CHECKS = ['NewApi'];

const lintBlock = () => `
    // ${MARKER}
    if (project.hasProperty('maglevNewApiLint')) {
        lint {
            checkOnly ${CHECKS.map((c) => `"${c}"`).join(', ')}
            fatal ${CHECKS.map((c) => `"${c}"`).join(', ')}
            abortOnError true
            checkDependencies false
            // Resolved from android/, where Gradle runs (prebuild regenerates it, plugins/ stays).
            lintConfig = file("$rootDir/../plugins/newapi-lint.xml")
            // The text report (build/reports/lint-results-release.txt) is printed into the CI log on failure.
            textReport true
            htmlReport true
            xmlReport false
        }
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
