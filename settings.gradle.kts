// Standalone build of the shared OconEco UI library (epic seanoc5/corpusminder-spring#1339).
//
// Apps don't use this file. Each app has this repo as a git submodule at `oconeco-ui/` and
// includes the library as its own subproject, `:oconeco-ui-lib`, from its settings.gradle.kts.
// This file exists so the library can be built and tested on its own here:
//   ./gradlew :oconeco-ui-lib:test
rootProject.name = "oconeco-ui"

include("oconeco-ui-lib")
