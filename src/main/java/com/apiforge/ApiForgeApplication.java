package com.apiforge;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
public class ApiForgeApplication {
    public static void main(String[] args) {
        SpringApplication.run(ApiForgeApplication.class, args);
    }
}
