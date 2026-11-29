package com.apiforge.gateway;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class GatewayController {

    private final GatewayService gateway;

    public GatewayController(GatewayService gateway) {
        this.gateway = gateway;
    }

    @RequestMapping("/gateway/{routeKey}/**")
    public ResponseEntity<byte[]> forward(
            @PathVariable String routeKey, HttpServletRequest request) {
        return gateway.forward(routeKey, request);
    }
}
