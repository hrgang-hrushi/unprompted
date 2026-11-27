package com.unprompted.web;

import com.unprompted.exception.UnpromptedException;

import java.io.IOException;

/**
 * One API endpoint. Handlers are written as method references, e.g. {@code library::add}.
 * They may throw any {@link UnpromptedException}; WebServer turns it into the error envelope.
 */
@FunctionalInterface
public interface ApiHandler {
    ApiResponse handle(ApiRequest request) throws UnpromptedException, IOException;
}
