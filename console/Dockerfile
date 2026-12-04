# Solar Desk: plain PHP 8 on Apache. No Composer packages; uses the bundled curl, json and mbstring.
FROM php:8.3-apache
RUN a2enmod rewrite headers \
 && sed -i 's/^Listen 80$/Listen 8080/' /etc/apache2/ports.conf \
 && echo 'ServerTokens Prod' >> /etc/apache2/conf-available/security.conf \
 && echo 'expose_php = Off' > /usr/local/etc/php/conf.d/console.ini \
 && echo 'variables_order = "EGPCS"' >> /usr/local/etc/php/conf.d/console.ini
COPY docker/apache.conf /etc/apache2/sites-available/000-default.conf
WORKDIR /app
COPY src ./src
COPY public ./public
ENV CONSOLE_DATA_DIR=/data
RUN mkdir -p /data && chown www-data:www-data /data
# Apache drops to www-data for requests; it needs root only to start. The chown lets an audit volume
# written by the earlier Node image (user node) carry over.
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD curl -fsS http://127.0.0.1:8080/healthz || exit 1
CMD ["sh", "-c", "chown -R www-data:www-data /data && exec apache2-foreground"]
