import org.jetbrains.kotlin.gradle.dsl.JvmTarget
import org.jetbrains.kotlin.gradle.tasks.KotlinCompile

// Shared OconEco UI library (epic seanoc5/corpusminder-spring#1339; see docs/oconeco-ui-lib.md).
// Apps include this directory as their `:oconeco-ui-lib` subproject from a git submodule of this
// repo, so this file must stay self-contained: plugin and Kotlin versions are declared here, not
// inherited. They must match every consuming app's own root build.gradle.kts (Gradle refuses
// two versions of one plugin in a build), so bump them here and in the apps together.
plugins {
    `java-library`
    kotlin("jvm") version "2.3.21"
    id("io.spring.dependency-management") version "1.1.7"
    // So the root build's jacocoTestCoverageVerification can fold this module's own test
    // execution data into the aggregate ratio (issue #1363 self-review) -- without this, the
    // `test` task here generates no .exec file at all and the carved-out classes just vanish
    // from the 0.41 floor's denominator along with their coverage.
    jacoco
}

java {
    toolchain {
        // Pin the compiler JDK so a consuming app compiles this module on a full JDK 21, not on
        // whatever JVM runs Gradle (a JRE-only 21 has no javac; seanoc5/fand-app#1931).
        languageVersion.set(JavaLanguageVersion.of(21))
    }
}

repositories {
    mavenCentral()
}

dependencyManagement {
    imports {
        mavenBom("org.springframework.boot:spring-boot-dependencies:4.1.1")
    }
}

dependencies {
    // Rendering/href-building only (UriComponentsBuilder, HtmlUtils) -- never spring-webmvc or
    // anything that would pull in a servlet container. The one exception: PanelStatesAdvice uses
    // @ControllerAdvice/@ModelAttribute, which live in spring-web itself (oconeco-ui#45).
    api("org.springframework:spring-web")
    // TablePage/TableModelBuilder.page(Page<*>) takes a Spring Data Page -- this module never
    // touches spring-data-jpa itself.
    api("org.springframework.data:spring-data-commons")
    api("jakarta.servlet:jakarta.servlet-api")
    implementation("org.slf4j:slf4j-api")
    implementation("org.jetbrains.kotlin:kotlin-stdlib")

    testImplementation("org.jetbrains.kotlin:kotlin-test")
    // Renders the templates/oconeco fragments in PanelFragmentTest (no Spring context needed).
    testImplementation("org.thymeleaf:thymeleaf")
    // th:field / #fields need the Spring dialect and a RequestContext (FieldFragmentTest).
    testImplementation("org.thymeleaf:thymeleaf-spring6")
    testImplementation("org.springframework:spring-webmvc")
    // MockHttpServletRequest for PanelStatesAdviceTest.
    testImplementation("org.springframework:spring-test")
    testImplementation(platform("org.junit:junit-bom:5.12.0"))
    testImplementation("org.junit.jupiter:junit-jupiter")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

tasks.withType<KotlinCompile> {
    compilerOptions {
        freeCompilerArgs.add("-Xjsr305=strict")
        jvmTarget.set(JvmTarget.JVM_21)
    }
}

tasks.withType<Test> {
    useJUnitPlatform()
    // CI's Fast lane passes a `--tests` filter built from scripts/ci/select-tests.sh's picks in
    // the root project's own src/main/kotlin|test/kotlin trees (issue #1055); that script has no
    // rule yet for this module's separate src/test/kotlin tree (issue #1363 self-review), so an
    // unrelated corpusminder-only change's filter almost never matches anything here. Gradle's
    // default (fail the build on zero matches) would then fail every such push outright -- this
    // module failing open to "ran, found nothing to run" instead is correct until select-tests.sh
    // either gains library-aware selection or this module's own run-everything trigger covers it.
    filter.isFailOnNoMatchingTests = false
}
