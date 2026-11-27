package com.unprompted.web;

import com.unprompted.exception.UnpromptedException;
import com.unprompted.service.NewsService;

/** {@code GET /api/news?topic=&limit=} */
public class NewsHandler {

    private final NewsService news;

    public NewsHandler(NewsService news) {
        this.news = news;
    }

    public ApiResponse list(ApiRequest request) throws UnpromptedException {
        String topic = request.query("topic", "all").trim().toLowerCase();
        int limit = request.queryInt("limit", 30);
        boolean refresh = request.query("refresh", "false").equals("true") || request.query("refresh", "").equals("1");
        return ApiResponse.ok(news.getNews(topic, limit, refresh));
    }
}
