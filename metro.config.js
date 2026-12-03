const { getDefaultConfig } = require("expo/metro-config");
const { withNativewind } = require("nativewind/metro");

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// PowerSync web support
config.resolver.unstable_conditionsByPlatform.web.push(
    "react-native-web"
);

// Preserve the original resolver
const originalResolver = config.resolver.resolveRequest;

// PowerSync SQL.js compatibility with React Native
config.resolver.resolveRequest = (context, moduleName, platform) => {

    if (
        platform !== "web" &&
        context.originModulePath.includes("adapter-sql-js") &&
        (
            moduleName === "node:fs" ||
            moduleName === "node:crypto" ||
            moduleName === "node:path"
        )
    ) {
        return { type: "empty" };
    }

    if (originalResolver) {
        return originalResolver(context, moduleName, platform);
    }

    return context.resolveRequest(context, moduleName, platform);
};

module.exports = withNativewind(config);