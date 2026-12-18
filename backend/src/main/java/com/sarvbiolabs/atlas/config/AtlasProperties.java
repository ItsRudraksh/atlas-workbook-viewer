package com.sarvbiolabs.atlas.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "atlas")
public class AtlasProperties {

    private Storage storage = new Storage();
    private Bootstrap bootstrap = new Bootstrap();

    public Storage getStorage() {
        return storage;
    }

    public void setStorage(Storage storage) {
        this.storage = storage;
    }

    public Bootstrap getBootstrap() {
        return bootstrap;
    }

    public void setBootstrap(Bootstrap bootstrap) {
        this.bootstrap = bootstrap;
    }

    public static class Storage {
        private String dir = "./data/storage";

        public String getDir() {
            return dir;
        }

        public void setDir(String dir) {
            this.dir = dir;
        }
    }

    public static class Bootstrap {
        private String rudrakshPassword = "";
        private String gautamPassword = "";
        private String abhishekPassword = "";

        public String getRudrakshPassword() {
            return rudrakshPassword;
        }

        public void setRudrakshPassword(String rudrakshPassword) {
            this.rudrakshPassword = rudrakshPassword;
        }

        public String getGautamPassword() {
            return gautamPassword;
        }

        public void setGautamPassword(String gautamPassword) {
            this.gautamPassword = gautamPassword;
        }

        public String getAbhishekPassword() {
            return abhishekPassword;
        }

        public void setAbhishekPassword(String abhishekPassword) {
            this.abhishekPassword = abhishekPassword;
        }
    }
}
