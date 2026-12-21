package com.triptrove.manager;

import liquibase.Contexts;
import liquibase.LabelExpression;
import liquibase.Liquibase;
import liquibase.changelog.ChangeSet;
import liquibase.database.jvm.JdbcConnection;
import liquibase.exception.LiquibaseException;
import liquibase.integration.spring.SpringResourceAccessor;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.DefaultResourceLoader;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.testcontainers.postgresql.PostgreSQLContainer;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.List;

final class MigrationDatabase {
    static final String CHANGELOG = "db/changelog/db.changelog-master.yaml";
    private final DataSource source;

    MigrationDatabase(PostgreSQLContainer postgres) {
        source = new DriverManagerDataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
    }

    JdbcClient client() {
        return JdbcClient.create(source);
    }

    void loadAttractions() {
        new ResourceDatabasePopulator(new ClassPathResource("db/attractions-test-data.sql")).execute(source);
    }

    void migrateTo(int changesets, String... labels) throws SQLException, LiquibaseException {
        try (var connection = source.getConnection(); var liquibase = openChangelog(connection, CHANGELOG)) {
            liquibase.update(changesets, new Contexts(), new LabelExpression(labels));
        }
    }

    void migrate(String... labels) throws SQLException, LiquibaseException {
        migrateChangelog(CHANGELOG, labels);
    }

    void migrateChangelog(String changelog, String... labels) throws SQLException, LiquibaseException {
        try (var connection = source.getConnection(); var liquibase = openChangelog(connection, changelog)) {
            liquibase.update(new Contexts(), new LabelExpression(labels));
        }
    }

    List<ChangeSet> pendingChanges() throws SQLException, LiquibaseException {
        try (var connection = source.getConnection(); var liquibase = openChangelog(connection, CHANGELOG)) {
            return liquibase.listUnrunChangeSets(new Contexts(), new LabelExpression());
        }
    }

    private Liquibase openChangelog(Connection connection, String changelog) throws LiquibaseException {
        return new Liquibase(changelog, new SpringResourceAccessor(new DefaultResourceLoader()), new JdbcConnection(connection));
    }
}
